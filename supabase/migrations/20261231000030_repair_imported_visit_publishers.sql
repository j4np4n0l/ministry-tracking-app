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
      and assigned_publisher_id is not null and assigned_publisher_id <> batch.requested_by)
      or exists(select 1 from public.visit_participants where visit_id = vid
        and (publisher_id is distinct from batch.requested_by)) then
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
