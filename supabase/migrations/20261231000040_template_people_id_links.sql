-- Reuse exported People IDs so round-trip imports also work without map pins.
create or replace function public.review_data_import(p_id uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '120s' as $$
declare batch public.data_imports; p jsonb; v jsonb; cid uuid; pid uuid; vid uuid;
  lat double precision; lng double precision; new_count int := 0; linked_count int := 0;
  visit_count int := 0; skipped_visits int := 0; partner text; partner_id uuid; seen uuid[]; created boolean;
begin
  if not public.is_admin() or not public.is_active_publisher() or not public.is_installation_owner(auth.uid()) then raise exception 'Installation owner required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(82943176);
  select * into batch from public.data_imports where id = p_id for update;
  if not found or batch.status <> 'pending' then raise exception 'Import is no longer pending'; end if;
  if not p_approve then
    update public.data_imports set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), payload = '{}' where id = p_id;
    return jsonb_build_object('status','rejected');
  end if;
  perform set_config('app.bulk_import','on',true);
  for p in select value from jsonb_array_elements(batch.payload->'people') loop
    if nullif(trim(p->>'key'),'') is null or nullif(trim(p->>'name'),'') is null then raise exception 'Invalid person'; end if;
    lat := (p->>'lat')::double precision; lng := (p->>'lng')::double precision;
    if (lat is null) <> (lng is null) or abs(lat) > 90 or abs(lng) > 180 then raise exception 'Invalid coordinates'; end if;
    cid := null;
    if batch.source = 'template' and (p->>'key') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into cid from public.contacts where id = (p->>'key')::uuid and not is_archived;
      if cid is not null and not exists (select 1 from public.contacts where id = cid
        and public.import_name(contact_name) = public.import_name(p->>'name')) then
        raise exception 'Person ID belongs to a different name. Check the exported row.';
      end if;
    end if;
    if cid is null then cid := public.import_person(p->>'name',lat,lng); end if;
    created := false;
    if cid is null then
      -- Ambiguous matches are skipped instead of creating another duplicate.
      if lat is not null and exists(select 1 from public.contacts c where not c.is_archived
        and public.import_name(c.contact_name) = public.import_name(p->>'name')
        and c.latitude is not null and c.longitude is not null
        and 12710000 * asin(sqrt(least(1.0,greatest(0.0,power(sin(radians(c.latitude-lat)/2),2) + cos(radians(lat))*cos(radians(c.latitude))*power(sin(radians(c.longitude-lng)/2),2))))) <= 20
      ) then raise exception 'Multiple matching People exist. Resolve the duplicate before approving.'; end if;
      insert into public.contacts(contact_name, date_recorded, city, address, age, age_range, province, latitude, longitude, bible_study, assigned_publisher_id, created_by)
      values(trim(p->>'name'),coalesce(nullif(p->>'date','')::date,current_date),nullif(p->>'city',''),nullif(p->>'address',''),
        (p->>'age')::integer,nullif(p->>'age_range',''),nullif(p->>'province',''),lat,lng,
        coalesce((p->>'study')::boolean,false),public.import_publisher(p->>'publisher'),batch.requested_by) returning id into cid;
      new_count := new_count + 1;
      created := true;
    else linked_count := linked_count + 1;
    end if;
    insert into public.data_import_people(import_id,source_key,contact_id,image_name,is_new)
    values(p_id,p->>'key',cid,nullif(lower(regexp_replace(replace(coalesce(p->>'image',''),chr(92),'/'), '^.*/', '')),''),created);
  end loop;
  for v in select value from jsonb_array_elements(batch.payload->'visits') loop
    select contact_id into cid from public.data_import_people where import_id = p_id and source_key = v->>'person';
    if cid is null or nullif(v->>'date','') is null then skipped_visits := skipped_visits + 1; continue; end if;
    pid := public.import_publisher(v->>'publisher');
    if exists(select 1 from public.visits where contact_id = cid and date_visited = (v->>'date')::date
      and coalesce(topic,'') = coalesce(v->>'topic','') and coalesce(remarks,'') = coalesce(v->>'remarks','')
      and coalesce(bible_text,'') = coalesce(v->>'bible','')) then
      skipped_visits := skipped_visits + 1; continue;
    end if;
    insert into public.visits(contact_id,date_visited,topic,bible_text,remarks,created_by,assigned_publisher_id)
    values(cid,(v->>'date')::date,nullif(v->>'topic',''),nullif(v->>'bible',''),nullif(v->>'remarks',''),batch.requested_by,pid) returning id into vid;
    seen := array[]::uuid[];
    if nullif(trim(v->>'publisher'),'') is not null then
      insert into public.visit_participants(visit_id,publisher_id,participant_name)
      values(vid,pid,coalesce((select full_name from public.profiles where id = pid),trim(v->>'publisher')));
      if pid is not null then seen := array_append(seen,pid); end if;
    end if;
    for partner in select trim(value) from regexp_split_to_table(coalesce(v->>'partners',''), '[;,]') value where trim(value) <> '' loop
      partner_id := public.import_publisher(partner);
      if partner_id is not null and not (partner_id = any(seen)) then
        insert into public.visit_participants(visit_id,publisher_id,participant_name)
        select vid,id,full_name from public.profiles where id = partner_id;
        seen := array_append(seen,partner_id);
      elsif partner_id is null then
        insert into public.visit_participants(visit_id,publisher_id,participant_name) values(vid,null,partner);
      end if;
    end loop;
    visit_count := visit_count + 1;
  end loop;
  perform set_config('app.bulk_import','off',true);
  insert into public.activity_log(actor_id,actor_name,action,resource,record_id,subject_name)
    select auth.uid(),full_name,'approved import','data_imports',p_id::text,
      new_count::text || ' People and ' || visit_count::text || ' Visits' from public.profiles where id = auth.uid();
  update public.data_imports set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(),
    result = jsonb_build_object('people_created',new_count,'people_linked',linked_count,'visits_created',visit_count,'visits_skipped',skipped_visits),
    payload = '{}' where id = p_id;
  return jsonb_build_object('status','approved','people_created',new_count,'people_linked',linked_count,'visits_created',visit_count,'visits_skipped',skipped_visits);
end $$;
