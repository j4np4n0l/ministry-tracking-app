create table if not exists public.data_imports (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('appsheet','template')),
  requested_by uuid not null references public.profiles(id),
  reviewed_by uuid references public.profiles(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  payload jsonb not null,
  result jsonb,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index if not exists data_imports_one_appsheet on public.data_imports(source)
  where source = 'appsheet' and status in ('pending','approved');
create table if not exists public.data_import_people (
  import_id uuid not null references public.data_imports(id) on delete cascade,
  source_key text not null,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  image_name text,
  is_new boolean not null,
  primary key(import_id, source_key)
);
create index if not exists data_import_image_idx on public.data_import_people(import_id, image_name);
create index if not exists contacts_import_name_idx on public.contacts(lower(regexp_replace(trim(contact_name), '\s+', ' ', 'g'))) where not is_archived;
alter table public.data_imports enable row level security;
alter table public.data_import_people enable row level security;
revoke all on public.data_imports, public.data_import_people from anon, authenticated;
grant select on public.data_imports, public.data_import_people to authenticated;
grant select, insert, update, delete on public.data_imports, public.data_import_people to service_role;
grant select, update on public.contacts to service_role;
drop policy if exists data_imports_elder_read on public.data_imports;
create policy data_imports_elder_read on public.data_imports for select to authenticated
  using ((select public.is_admin()) and (select public.is_active_publisher()));
drop policy if exists data_import_people_elder_read on public.data_import_people;
create policy data_import_people_elder_read on public.data_import_people for select to authenticated
  using ((select public.is_admin()) and (select public.is_active_publisher()));

create or replace function public.import_name(s text) returns text language sql immutable
as $$ select lower(regexp_replace(trim(coalesce(s,'')), '\s+', ' ', 'g')) $$;
create index if not exists contacts_import_normalized_idx on public.contacts(public.import_name(contact_name)) where not is_archived;
create index if not exists visits_import_lookup_idx on public.visits(contact_id,date_visited);
create or replace function public.import_publisher(s text) returns uuid language sql stable security definer
set search_path = public, pg_temp as $$
  select case when count(*) = 1 then min(id::text)::uuid else null end
  from public.profiles where is_active and role <> 'circuit_overseer'
    and public.import_name(full_name) = public.import_name(s) and public.import_name(s) <> '';
$$;
create or replace function public.import_person(s text, lat double precision, lng double precision)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select case when count(*) = 1 then min(id::text)::uuid else null end from public.contacts
  where not is_archived and public.import_name(contact_name) = public.import_name(s)
    and latitude is not null and longitude is not null and lat is not null and lng is not null
    and 12710000 * asin(sqrt(least(1.0, greatest(0.0,
      power(sin(radians(latitude-lat)/2),2) + cos(radians(lat))*cos(radians(latitude))*power(sin(radians(longitude-lng)/2),2)
    )))) <= 20;
$$;
revoke all on function public.import_name(text), public.import_publisher(text), public.import_person(text,double precision,double precision) from public, anon, authenticated;
grant execute on function public.import_name(text) to authenticated, service_role;

-- Only the server may submit a validated workbook. Approval applies the entire batch atomically.
create or replace function public.submit_data_import(p_actor uuid, p_source text, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare result_id uuid;
begin
  if not exists(select 1 from public.profiles where id = p_actor and role = 'admin' and is_active) then raise exception 'Active elder required'; end if;
  if p_source not in ('appsheet','template') or jsonb_typeof(p_payload->'people') <> 'array'
    or jsonb_typeof(p_payload->'visits') <> 'array' then raise exception 'Invalid import'; end if;
  if jsonb_array_length(p_payload->'people') not between 1 and 10000 or jsonb_array_length(p_payload->'visits') > 20000 then raise exception 'Import too large'; end if;
  insert into public.data_imports(source, requested_by, payload) values(p_source,p_actor,p_payload) returning id into result_id;
  return result_id;
end $$;
revoke all on function public.submit_data_import(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.submit_data_import(uuid,text,jsonb) to service_role;

create or replace function public.review_data_import(p_id uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp set statement_timeout = '120s' as $$
declare batch public.data_imports; p jsonb; v jsonb; cid uuid; pid uuid; vid uuid;
  lat double precision; lng double precision; new_count int := 0; linked_count int := 0;
  visit_count int := 0; skipped_visits int := 0; partner text; partner_id uuid; seen uuid[]; created boolean;
begin
  if not public.is_admin() or not public.is_active_publisher() then raise exception 'Active elder required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(82943176);
  select * into batch from public.data_imports where id = p_id for update;
  if not found or batch.status <> 'pending' then raise exception 'Import is no longer pending'; end if;
  if batch.requested_by = auth.uid() then raise exception 'Another elder must review this import'; end if;
  if not exists(select 1 from public.profiles where id = batch.requested_by and role = 'admin' and is_active) then raise exception 'Requester is no longer an active elder'; end if;
  if not p_approve then
    update public.data_imports set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), payload = '{}' where id = p_id;
    return jsonb_build_object('status','rejected');
  end if;
  perform set_config('app.bulk_import','on',true);
  for p in select value from jsonb_array_elements(batch.payload->'people') loop
    if nullif(trim(p->>'key'),'') is null or nullif(trim(p->>'name'),'') is null then raise exception 'Invalid person'; end if;
    lat := (p->>'lat')::double precision; lng := (p->>'lng')::double precision;
    if (lat is null) <> (lng is null) or abs(lat) > 90 or abs(lng) > 180 then raise exception 'Invalid coordinates'; end if;
    cid := public.import_person(p->>'name',lat,lng);
    created := false;
    if cid is null then
      -- Ambiguous matches are skipped instead of creating another duplicate.
      if lat is not null and exists(select 1 from public.contacts c where not c.is_archived
        and public.import_name(c.contact_name) = public.import_name(p->>'name')
        and c.latitude is not null and c.longitude is not null
        and 12710000 * asin(sqrt(least(1.0,greatest(0.0,power(sin(radians(c.latitude-lat)/2),2) + cos(radians(lat))*cos(radians(c.latitude))*power(sin(radians(c.longitude-lng)/2),2))))) <= 20
      ) then raise exception 'Multiple matching People exist. Resolve the duplicate before approving.'; end if;
      insert into public.contacts(contact_name, date_recorded, city, address, age, province, latitude, longitude, bible_study, assigned_publisher_id, created_by)
      values(trim(p->>'name'),coalesce(nullif(p->>'date','')::date,current_date),nullif(p->>'city',''),nullif(p->>'address',''),
        (p->>'age')::integer,nullif(p->>'province',''),lat,lng,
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
    if pid is not null then
      insert into public.visit_participants(visit_id,publisher_id,participant_name) select vid,id,full_name from public.profiles where id = pid;
      seen := array_append(seen,pid);
    end if;
    for partner in select trim(value) from regexp_split_to_table(coalesce(v->>'partners',''), '[;,]') value where trim(value) <> '' loop
      partner_id := public.import_publisher(partner);
      if partner_id is not null and not (partner_id = any(seen)) then
        insert into public.visit_participants(visit_id,publisher_id,participant_name)
        select vid,id,full_name from public.profiles where id = partner_id;
        seen := array_append(seen,partner_id);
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
revoke all on function public.review_data_import(uuid,boolean) from public, anon;
grant execute on function public.review_data_import(uuid,boolean) to authenticated;
notify pgrst, 'reload schema';

-- Bulk imports produce one summary log instead of thousands of entries.
create or replace function public.record_workspace_activity()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor uuid := auth.uid();
  actor_label text;
  subject_label text;
  requester_label text;
  resource_label text := tg_table_name;
  action_label text := lower(tg_op);
  rid text;
  row_data jsonb;
begin
  if current_setting('app.bulk_import',true) = 'on' and public.is_admin()
     and tg_table_name in ('contacts','visits','visit_participants') then return coalesce(new,old); end if;
  if actor is null then return coalesce(new, old); end if;
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  rid := row_data->>'id';
  select full_name into actor_label from public.profiles where id = actor;

  if tg_table_name = 'sensitive_change_requests' then
    -- The account changes use the server's service key. Record the approved
    -- action here, with the reviewer and the subject saved before deletion.
    if tg_op = 'UPDATE' and old.status = new.status then return new; end if;
    if tg_op = 'UPDATE' and new.status not in ('approved','rejected') then return new; end if;
    resource_label := 'profiles';
    rid := row_data->>'target_id';
    subject_label := row_data->>'subject_name';
    requester_label := row_data->>'requester_name';
    if tg_op = 'INSERT' then
      action_label := 'requested ' || coalesce(row_data->>'action', 'account change');
    elsif row_data->>'status' = 'rejected' then
      action_label := 'rejected ' || coalesce(row_data->>'action', 'account change');
    else
      action_label := case row_data->>'action'
        when 'publisher.create' then 'created'
        when 'publisher.edit' then 'updated'
        when 'publisher.delete' then 'deleted'
        when 'publisher.pin' then 'regenerated PIN'
        when 'publisher.group' then 'changed group'
        else 'approved' end;
    end if;
  elsif tg_table_name = 'contacts' then
    subject_label := row_data->>'contact_name';
  elsif tg_table_name = 'profiles' then
    subject_label := row_data->>'full_name';
  elsif tg_table_name in ('territories','groups') then
    subject_label := row_data->>'name';
  elsif tg_table_name = 'visits' then
    select contact_name into subject_label from public.contacts where id = (row_data->>'contact_id')::uuid;
  elsif tg_table_name = 'visit_participants' then
    select c.contact_name into subject_label from public.visits v
    join public.contacts c on c.id = v.contact_id where v.id = (row_data->>'visit_id')::uuid;
  elsif tg_table_name = 'territory_history' then
    select name into subject_label from public.territories where id = (row_data->>'territory_id')::uuid;
  elsif tg_table_name = 'deletion_requests' then
    if tg_op = 'UPDATE' and old.status = new.status then return new; end if;
    select full_name into requester_label from public.profiles where id = (row_data->>'requested_by')::uuid;
    rid := row_data->>'record_id';
    resource_label := case row_data->>'record_type' when 'contact' then 'contacts' when 'visit' then 'visits' else 'deletion_requests' end;
    if row_data->>'record_type' = 'contact' then
      select contact_name into subject_label from public.contacts where id::text = rid;
    elsif row_data->>'record_type' = 'visit' then
      select c.contact_name into subject_label from public.visits v
        join public.contacts c on c.id = v.contact_id where v.id::text = rid;
    end if;
    if subject_label is null then
      select a.subject_name into subject_label from public.activity_log a
        where a.record_id = rid and a.subject_name is not null order by a.id desc limit 1;
    end if;
    action_label := case when tg_op = 'INSERT' then 'requested deletion'
      when row_data->>'status' = 'approved' then 'approved deletion'
      when row_data->>'status' = 'rejected' then 'rejected deletion'
      else action_label end;
  end if;

  insert into public.activity_log(actor_id, actor_name, action, resource, record_id, subject_name, requester_name)
  values (actor, actor_label, action_label, resource_label, rid, subject_label, requester_label);
  return coalesce(new, old);
end $$;

create or replace function public.notify_assigned_publisher_of_visit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare assigned_id uuid; person_name text;
begin
  if current_setting('app.bulk_import',true) = 'on' and public.is_admin() then return new; end if;
  select assigned_publisher_id,contact_name into assigned_id,person_name from public.contacts where id = new.contact_id;
  if assigned_id is not null and assigned_id is distinct from new.created_by then
    insert into public.user_notifications(recipient_id,title,message,href)
    values(assigned_id,'New visit recorded','A visit was added for ' || coalesce(person_name,'a person assigned to you') || '.', '/visits');
  end if;
  return new;
end $$;
