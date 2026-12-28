-- Repair only uniquely matched, unchanged AppSheet visit content from the original workbook.
create or replace function public.repair_imported_visit_publishers(
  p_actor uuid, p_batch uuid, p_visits jsonb, p_apply boolean default false
) returns jsonb language plpgsql security definer
set search_path = public, pg_temp set statement_timeout = '120s' as $$
declare batch public.data_imports; v record; vid uuid; pid uuid; partner_id uuid;
  partner text; seen uuid[]; affected int := 0; skipped int := 0; matches int;
begin
  if not public.is_installation_owner(p_actor) or not exists(
    select 1 from public.profiles where id = p_actor and role = 'admin' and is_active
  ) then raise exception 'Installation owner required' using errcode = '42501'; end if;
  select * into batch from public.data_imports where id = p_batch for update;
  if not found or batch.source <> 'appsheet' or batch.status <> 'approved' then
    raise exception 'Applied AppSheet import required';
  end if;
  if jsonb_typeof(p_visits) <> 'array' or jsonb_array_length(p_visits) > 20000 then
    raise exception 'Invalid visits';
  end if;
  if p_apply then perform set_config('app.bulk_import','on',true); end if;
  for v in
    select x.*, count(*) over (partition by x.person,x.date,x.topic,x.bible,x.remarks) as source_count
    from jsonb_to_recordset(p_visits) as x(person text, date text, topic text, bible text,
      remarks text, publisher text, partners text)
  loop
    if v.source_count <> 1 then skipped := skipped + 1; continue; end if;
    select count(*), min(t.id::text)::uuid into matches,vid
    from public.visits t join public.data_import_people m on m.contact_id = t.contact_id
    where m.import_id = p_batch and m.source_key = v.person
      and t.created_by = batch.requested_by and t.date_visited = v.date::date
      and coalesce(t.topic,'') = coalesce(v.topic,'')
      and coalesce(t.bible_text,'') = coalesce(v.bible,'')
      and coalesce(t.remarks,'') = coalesce(v.remarks,'');
    if matches <> 1 or exists(select 1 from public.visits where id = vid
      and assigned_publisher_id is not null and assigned_publisher_id <> batch.requested_by
      and assigned_publisher_id is distinct from public.import_publisher(v.publisher))
      or exists(select 1 from public.visit_participants vp where vp.visit_id = vid
        and vp.publisher_id is distinct from batch.requested_by
        and public.import_name(vp.participant_name) <> public.import_name(v.publisher)
        and not exists(select 1 from regexp_split_to_table(coalesce(v.partners,''),'[;,]') part
          where public.import_name(part) = public.import_name(vp.participant_name))) then
      skipped := skipped + 1; continue;
    end if;
    if nullif(trim(v.publisher),'') is null and nullif(trim(v.partners),'') is null then
      skipped := skipped + 1; continue;
    end if;
    if p_apply then
      pid := public.import_publisher(v.publisher);
      update public.visits set assigned_publisher_id = pid where id = vid;
      delete from public.visit_participants where visit_id = vid;
      seen := array[]::uuid[];
      if nullif(trim(v.publisher),'') is not null then
        insert into public.visit_participants(visit_id,publisher_id,participant_name)
        values(vid,pid,coalesce((select full_name from public.profiles where id = pid),trim(v.publisher)));
        if pid is not null then seen := array_append(seen,pid); end if;
      end if;
      for partner in select trim(value) from regexp_split_to_table(coalesce(v.partners,''),'[;,]') value where trim(value) <> '' loop
        partner_id := public.import_publisher(partner);
        if partner_id is null or not (partner_id = any(seen)) then
          insert into public.visit_participants(visit_id,publisher_id,participant_name)
          values(vid,partner_id,coalesce((select full_name from public.profiles where id = partner_id),partner));
          if partner_id is not null then seen := array_append(seen,partner_id); end if;
        end if;
      end loop;
    end if;
    affected := affected + 1;
  end loop;
  if p_apply then
    perform set_config('app.bulk_import','off',true);
    insert into public.activity_log(actor_id,actor_name,action,resource,record_id,subject_name)
      select p_actor,full_name,'repaired import','data_imports',p_batch::text,
        affected::text || ' Visit publisher lists' from public.profiles where id = p_actor;
  end if;
  return jsonb_build_object('matched',affected,'skipped',skipped,'applied',p_apply);
end $$;
revoke all on function public.repair_imported_visit_publishers(uuid,uuid,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.repair_imported_visit_publishers(uuid,uuid,jsonb,boolean) to service_role;

-- Fill only missing assignments on People created by this import.
create or replace function public.repair_import_publisher_links(
  p_actor uuid, p_batch uuid, p_people jsonb, p_visits jsonb, p_apply boolean default false
) returns jsonb language plpgsql security definer
set search_path = public, pg_temp set statement_timeout = '120s' as $$
declare result jsonb; total int;
begin
  if not public.is_installation_owner(p_actor) or not exists(
    select 1 from public.profiles where id = p_actor and role = 'admin' and is_active
  ) then raise exception 'Installation owner required' using errcode = '42501'; end if;
  if not exists(select 1 from public.data_imports where id = p_batch and source = 'appsheet' and status = 'approved')
    or jsonb_typeof(p_people) <> 'array' or jsonb_array_length(p_people) > 10000 then
    raise exception 'Invalid import';
  end if;
  result := public.repair_imported_visit_publishers(p_actor,p_batch,p_visits,p_apply);
  select count(*) into total from jsonb_to_recordset(p_people) as p(key text, publisher text)
    join public.data_import_people m on m.import_id = p_batch and m.source_key = p.key and m.is_new
    join public.contacts c on c.id = m.contact_id
    where c.assigned_publisher_id is null and public.import_publisher(p.publisher) is not null;
  if p_apply then
    perform set_config('app.bulk_import','on',true);
    update public.contacts c set assigned_publisher_id = public.import_publisher(p.publisher)
      from jsonb_to_recordset(p_people) as p(key text, publisher text)
      join public.data_import_people m on m.import_id = p_batch and m.source_key = p.key and m.is_new
      where c.id = m.contact_id and c.assigned_publisher_id is null
        and public.import_publisher(p.publisher) is not null;
    perform set_config('app.bulk_import','off',true);
  end if;
  return result || jsonb_build_object('people_linked',total);
end $$;
revoke all on function public.repair_import_publisher_links(uuid,uuid,jsonb,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.repair_import_publisher_links(uuid,uuid,jsonb,jsonb,boolean) to service_role;
