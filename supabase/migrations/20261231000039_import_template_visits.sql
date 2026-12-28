-- Import visits independently using existing People IDs from an export.
create or replace function public.import_template_visits(p_actor uuid, p_visits jsonb, p_apply boolean default false)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp set statement_timeout = '120s' as $$
declare v record; cid uuid; pid uuid; vid uuid; partner text; partner_id uuid;
  seen uuid[]; fingerprints text[] := array[]::text[]; fingerprint text;
  created_count int := 0; skipped int := 0; invalid int := 0; issues text[] := array[]::text[];
  row_error text;
begin
  if not public.is_installation_owner(p_actor) or not exists (
    select 1 from public.profiles where id = p_actor and role = 'admin' and is_active
  ) then raise exception 'Installation owner required' using errcode = '42501'; end if;
  if jsonb_typeof(p_visits) <> 'array' or jsonb_array_length(p_visits) not between 1 and 20000 then
    raise exception 'Provide 1 to 20,000 Visits';
  end if;
  perform pg_advisory_xact_lock(82943176);
  if p_apply then perform set_config('app.bulk_import','on',true); end if;
  for v in select * from jsonb_to_recordset(p_visits) as x(
    key text, person text, date text, topic text, bible text, remarks text, publisher text, partners text
  ) loop
    row_error := null;
    cid := v.person::uuid;
    if not exists (select 1 from public.contacts where id = cid and not is_archived) then
      row_error := 'Person ID was not found';
    end if;
    pid := public.import_publisher(v.publisher);
    if nullif(trim(v.publisher),'') is not null and pid is null then row_error := 'Publisher was not uniquely matched'; end if;
    for partner in select trim(value) from regexp_split_to_table(coalesce(v.partners,''),'[;,]') value where trim(value) <> '' loop
      if public.import_publisher(partner) is null then row_error := 'A Partner was not uniquely matched'; end if;
    end loop;
    if row_error is not null then
      invalid := invalid + 1;
      if cardinality(issues) < 100 then issues := array_append(issues, v.key || ': ' || row_error); end if;
      continue;
    end if;
    fingerprint := md5(jsonb_build_array(cid,v.date,coalesce(v.topic,''),coalesce(v.bible,''),coalesce(v.remarks,''))::text);
    if fingerprint = any(fingerprints) or exists (
      select 1 from public.visits where contact_id = cid and date_visited = v.date::date
        and coalesce(topic,'') = coalesce(v.topic,'') and coalesce(bible_text,'') = coalesce(v.bible,'')
        and coalesce(remarks,'') = coalesce(v.remarks,'')
    ) then skipped := skipped + 1; continue; end if;
    fingerprints := array_append(fingerprints,fingerprint);
    if p_apply then
      insert into public.visits(contact_id,date_visited,topic,bible_text,remarks,created_by,assigned_publisher_id)
      values(cid,v.date::date,nullif(v.topic,''),nullif(v.bible,''),nullif(v.remarks,''),p_actor,pid) returning id into vid;
      seen := array[]::uuid[];
      if pid is not null then
        insert into public.visit_participants(visit_id,publisher_id,participant_name)
        select vid,id,full_name from public.profiles where id = pid;
        seen := array_append(seen,pid);
      end if;
      for partner in select trim(value) from regexp_split_to_table(coalesce(v.partners,''),'[;,]') value where trim(value) <> '' loop
        partner_id := public.import_publisher(partner);
        if partner_id is not null and not (partner_id = any(seen)) then
          insert into public.visit_participants(visit_id,publisher_id,participant_name)
          select vid,id,full_name from public.profiles where id = partner_id;
          seen := array_append(seen,partner_id);
        end if;
      end loop;
    end if;
    created_count := created_count + 1;
  end loop;
  if p_apply then
    if invalid > 0 then raise exception 'Correct invalid Visits before importing'; end if;
    perform set_config('app.bulk_import','off',true);
    insert into public.activity_log(actor_id,actor_name,action,resource,record_id,subject_name)
      select p_actor,full_name,'imported','visits',null,created_count::text || ' Visits' from public.profiles where id = p_actor;
  end if;
  return jsonb_build_object('eligible',created_count,'skipped',skipped,'invalid',invalid,'issues',issues,'applied',p_apply);
end $$;
revoke all on function public.import_template_visits(uuid,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.import_template_visits(uuid,jsonb,boolean) to service_role;
