-- Account types, contact email and role permissions.
begin;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('publisher','admin','ministerial_servant','circuit_overseer'));
alter table public.profiles add column if not exists contact_email text;
grant select (contact_email) on public.profiles to authenticated;
alter table public.profile_change_requests add column if not exists requested_email text;
alter table public.profile_change_requests add column if not exists email_change_included boolean not null default false;
update public.profiles p set contact_email = lower(u.email)
from auth.users u where u.id = p.id and u.email is not null
  and u.email not like '%@publisher.invalid' and p.contact_email is null;

create or replace function public.validate_contact_email(value text)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select value is null or (length(value) <= 254 and value ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$');
$$;
alter table public.profiles drop constraint if exists profiles_contact_email_check;
alter table public.profiles add constraint profiles_contact_email_check check (public.validate_contact_email(contact_email));
alter table public.profile_change_requests drop constraint if exists profile_requested_email_check;
alter table public.profile_change_requests add constraint profile_requested_email_check check (public.validate_contact_email(requested_email));

create or replace function public.save_approved_contact_email()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.status = 'pending' and new.status = 'approved' and new.email_change_included then
    update public.profiles set contact_email = new.requested_email where id = new.requested_by;
  end if;
  return new;
end $$;
drop trigger if exists save_approved_contact_email on public.profile_change_requests;
create trigger save_approved_contact_email after update of status on public.profile_change_requests
for each row execute function public.save_approved_contact_email();

create or replace function public.update_own_elder_profile(p_first text, p_last text, p_email text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() or not public.validate_contact_email(p_email) then
    raise exception 'Active elder and valid email required' using errcode = '42501';
  end if;
  perform public.update_own_admin_profile_name_parts(p_first, p_last);
  update public.profiles set contact_email = lower(nullif(trim(p_email), '')) where id = auth.uid();
end $$;
revoke all on function public.update_own_elder_profile(text,text,text) from public;
grant execute on function public.update_own_elder_profile(text,text,text) to authenticated;

create or replace function public.has_ministry_role(wanted text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.profiles where id = auth.uid() and is_active and role = wanted);
$$;
revoke all on function public.has_ministry_role(text) from public;
grant execute on function public.has_ministry_role(text) to authenticated;

alter table public.visits add column if not exists assigned_publisher_id uuid references public.profiles(id) on delete set null;

-- An overseer never belongs to a group or appears as an assigned publisher.
create or replace function public.enforce_publisher_role_links()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'profiles' then
    if new.role = 'circuit_overseer' then
      if new.group_id is not null
        or exists(select 1 from public.contacts where assigned_publisher_id = new.id) then
        raise exception 'Remove current People assignments before making this account a Circuit Overseer.';
      end if;
    end if;
  elsif tg_table_name = 'contacts' then
    if exists(select 1 from public.profiles where id = new.assigned_publisher_id and role = 'circuit_overseer') then
      raise exception 'A Circuit Overseer cannot be assigned as a publisher.';
    end if;
  elsif tg_table_name = 'visits' then
    if exists(select 1 from public.profiles where id = new.assigned_publisher_id and role = 'circuit_overseer') then
      raise exception 'A Circuit Overseer cannot be the assigned publisher.';
    end if;
  elsif tg_table_name = 'visit_participants' then
    if exists(select 1 from public.profiles where id = new.publisher_id and role = 'circuit_overseer') then
      raise exception 'A Circuit Overseer cannot be listed as a publisher.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists enforce_role_links on public.profiles;
create trigger enforce_role_links before insert or update of role, group_id on public.profiles
for each row execute function public.enforce_publisher_role_links();
drop trigger if exists enforce_role_links on public.contacts;
create trigger enforce_role_links before insert or update of assigned_publisher_id on public.contacts
for each row execute function public.enforce_publisher_role_links();
drop trigger if exists enforce_role_links on public.visits;
create trigger enforce_role_links before insert or update of assigned_publisher_id on public.visits
for each row execute function public.enforce_publisher_role_links();
drop trigger if exists enforce_role_links on public.visit_participants;
create trigger enforce_role_links before insert or update of publisher_id on public.visit_participants
for each row execute function public.enforce_publisher_role_links();

-- Overseers can insert People and visits, including participants on their own visits.
-- Other workspace writes remain read-only for this role.
do $$
declare t text;
begin
  foreach t in array array['contacts','visits','visit_participants','territories','territory_history','groups','cities','deletion_requests'] loop
    execute format('drop policy if exists overseer_no_update on public.%I', t);
    execute format('create policy overseer_no_update on public.%I as restrictive for update to authenticated using (not public.has_ministry_role(''circuit_overseer'')) with check (not public.has_ministry_role(''circuit_overseer''))', t);
    execute format('drop policy if exists overseer_no_delete on public.%I', t);
    execute format('create policy overseer_no_delete on public.%I as restrictive for delete to authenticated using (not public.has_ministry_role(''circuit_overseer''))', t);
  end loop;
  foreach t in array array['territories','territory_history','groups','cities','deletion_requests'] loop
    execute format('drop policy if exists overseer_no_insert on public.%I', t);
    execute format('create policy overseer_no_insert on public.%I as restrictive for insert to authenticated with check (not public.has_ministry_role(''circuit_overseer''))', t);
  end loop;
end $$;
drop policy if exists overseer_own_visit_participants on public.visit_participants;
create policy overseer_own_visit_participants on public.visit_participants as restrictive for insert to authenticated
with check (not public.has_ministry_role('circuit_overseer') or exists (
  select 1 from public.visits v where v.id = visit_id and v.created_by = auth.uid()
));

-- Ministerial Servants can review visit deletion requests only.
drop policy if exists servant_read_visit_requests on public.deletion_requests;
create policy servant_read_visit_requests on public.deletion_requests for select to authenticated
using (public.has_ministry_role('ministerial_servant') and record_type = 'visit');
create or replace function public.review_servant_visit_deletion(request_id uuid, decision text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.deletion_requests;
begin
  if not public.has_ministry_role('ministerial_servant') or decision not in ('approved','rejected') then
    raise exception 'Ministerial Servant and valid decision required' using errcode = '42501';
  end if;
  select * into r from public.deletion_requests where id = request_id and status = 'pending' for update;
  if not found or r.record_type <> 'visit' or r.requested_by = auth.uid() then
    raise exception 'Another authorized reviewer must review a pending visit request' using errcode = '42501';
  end if;
  if decision = 'approved' then
    delete from public.visits where id = r.record_id;
    if not found then raise exception 'Visit no longer exists'; end if;
  end if;
  update public.deletion_requests set status = decision, reviewed_by = auth.uid(), reviewed_at = now() where id = r.id;
  return jsonb_build_object('decision', decision, 'photo_path', null);
end $$;
revoke all on function public.review_servant_visit_deletion(uuid,text) from public;
grant execute on function public.review_servant_visit_deletion(uuid,text) to authenticated;

create table if not exists public.territory_assignment_requests (
  id uuid primary key default gen_random_uuid(),
  territory_id uuid not null references public.territories(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  requested_by uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index if not exists territory_assignment_pending_unique on public.territory_assignment_requests(territory_id, group_id) where status = 'pending';
alter table public.territory_assignment_requests enable row level security;
revoke all on public.territory_assignment_requests from anon, authenticated;
grant select on public.territory_assignment_requests to authenticated;
drop policy if exists territory_requests_read on public.territory_assignment_requests;
create policy territory_requests_read on public.territory_assignment_requests for select to authenticated
using (requested_by = auth.uid() or public.is_admin());

create or replace function public.request_my_territory(p_territory uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare g uuid;
begin
  if not public.has_ministry_role('ministerial_servant') then raise exception 'Ministerial Servant required'; end if;
  select group_id into g from public.profiles where id = auth.uid();
  if g is null then raise exception 'Join a group first'; end if;
  perform 1 from public.territories where id = p_territory and status = 'available' for update;
  if not found then raise exception 'Territory is not available'; end if;
  insert into public.territory_assignment_requests(territory_id, group_id, requested_by) values (p_territory, g, auth.uid());
  insert into public.user_notifications(recipient_id,title,message,href)
  select id, 'Territory assignment requested', 'A group requested a territory assignment.', '/settings'
  from public.profiles where role = 'admin' and is_active;
end $$;
create or replace function public.review_territory_assignment(p_request uuid, p_decision text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.territory_assignment_requests;
begin
  if not public.is_admin() or p_decision not in ('approved','rejected') then raise exception 'Active elder and valid decision required'; end if;
  select * into r from public.territory_assignment_requests where id = p_request and status = 'pending' for update;
  if not found then raise exception 'Request is no longer pending'; end if;
  if p_decision = 'approved' then
    update public.territories set group_id = r.group_id, status = 'assigned', assigned_publisher_id = null
      where id = r.territory_id and status = 'available';
    if not found then raise exception 'Territory is no longer available'; end if;
    insert into public.territory_history(territory_id, action, group_id, worked_at, recorded_by)
    values (r.territory_id, 'assigned', r.group_id, current_date, auth.uid());
  end if;
  update public.territory_assignment_requests set status = p_decision, reviewed_by = auth.uid(), reviewed_at = now() where id = r.id;
  if r.requested_by is not null then
    insert into public.user_notifications(recipient_id,title,message,href)
    values (r.requested_by, 'Territory request reviewed', 'Your territory request was ' || p_decision || '.', '/territories');
  end if;
end $$;
create or replace function public.complete_my_territory(p_territory uuid, p_date date)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare g uuid;
begin
  if not public.has_ministry_role('ministerial_servant') or p_date is null or p_date > current_date then
    raise exception 'Ministerial Servant and valid completion date required';
  end if;
  select group_id into g from public.profiles where id = auth.uid();
  if g is null then raise exception 'Join a group first'; end if;
  update public.territories set status = 'completed' where id = p_territory and group_id = g and status = 'assigned';
  if not found then raise exception 'Assigned territory for your group required'; end if;
  insert into public.territory_history(territory_id, action, group_id, worked_at, recorded_by)
  values (p_territory, 'completed', g, p_date, auth.uid());
end $$;
revoke all on function public.request_my_territory(uuid), public.review_territory_assignment(uuid,text), public.complete_my_territory(uuid,date) from public;
grant execute on function public.request_my_territory(uuid), public.review_territory_assignment(uuid,text), public.complete_my_territory(uuid,date) to authenticated;

-- Servants may log worked entries for their own group only.
drop policy if exists servant_log_guard on public.territory_history;
create policy servant_log_guard on public.territory_history as restrictive for insert to authenticated
with check (not public.has_ministry_role('ministerial_servant') or (
  action = 'worked' and recorded_by = auth.uid() and exists (
    select 1 from public.territories t join public.profiles p on p.id = auth.uid()
    where t.id = territory_id and t.group_id is not null and t.group_id = p.group_id and t.status = 'assigned'
  )
));
create or replace function public.edit_visit_record(
  p_visit_id uuid, p_date date, p_topic text, p_bible_text text,
  p_remarks text, p_participants uuid[]
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare original public.visits%rowtype;
begin
  if auth.uid() is null or not public.is_active_publisher() or public.has_ministry_role('circuit_overseer') then
    raise exception 'Active account required' using errcode = '42501';
  end if;
  if p_date is null then raise exception 'Visit date is required'; end if;
  select * into original from public.visits where id = p_visit_id for update;
  if not found then raise exception 'Visit not found'; end if;
  if exists (select 1 from unnest(coalesce(p_participants, '{}'::uuid[])) as x(id)
    left join public.profiles p on p.id = x.id where p.id is null) then
    raise exception 'A selected publisher was not found';
  end if;
  update public.visits set date_visited = p_date, topic = nullif(trim(p_topic), ''),
    bible_text = nullif(trim(p_bible_text), ''), remarks = nullif(trim(p_remarks), ''),
    updated_by = auth.uid(), updated_at = now(),
    assigned_publisher_id = case when original.assigned_publisher_id is null then null
      when original.assigned_publisher_id = original.created_by or original.assigned_publisher_id = any(coalesce(p_participants, '{}'::uuid[])) then original.assigned_publisher_id
      else null end where id = p_visit_id;

  -- Keep historical free-text participants and the original creator.
  delete from public.visit_participants where visit_id = p_visit_id and publisher_id is not null
    and not (publisher_id = any(coalesce(p_participants, '{}'::uuid[])));
  insert into public.visit_participants(visit_id, publisher_id, participant_name)
    select p_visit_id, p.id, p.full_name from public.profiles p
    where p.id = any(coalesce(p_participants, '{}'::uuid[]))
      and p.id is distinct from original.created_by
      and not exists (select 1 from public.visit_participants vp where vp.visit_id = p_visit_id and vp.publisher_id = p.id);
end $$;

-- Save an Overseer's visit and its selected publishers atomically.
create or replace function public.record_overseer_visit(
  p_contact uuid, p_date date, p_topic text, p_bible_text text, p_remarks text,
  p_assigned uuid, p_partners uuid[]
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.visits; ids uuid[];
begin
  if not public.has_ministry_role('circuit_overseer') then raise exception 'Circuit Overseer required' using errcode = '42501'; end if;
  if p_date is null or p_assigned is null or not exists(select 1 from public.contacts where id = p_contact and not is_archived) then
    raise exception 'Select a person, date and assigned publisher';
  end if;
  select array_agg(distinct x) into ids from unnest(array_prepend(p_assigned, coalesce(p_partners, '{}'::uuid[]))) x;
  if exists(select 1 from unnest(ids) x left join public.profiles p on p.id = x
    where p.id is null or not p.is_active or p.role = 'circuit_overseer') then
    raise exception 'Select active publishers';
  end if;
  insert into public.visits(contact_id,date_visited,topic,bible_text,remarks,created_by,assigned_publisher_id)
  values(p_contact,p_date,nullif(trim(p_topic),''),nullif(trim(p_bible_text),''),nullif(trim(p_remarks),''),auth.uid(),p_assigned)
  returning * into v;
  insert into public.visit_participants(visit_id,publisher_id,participant_name)
  select v.id,p.id,p.full_name from public.profiles p where p.id = any(ids);
  return to_jsonb(v);
end $$;
revoke all on function public.record_overseer_visit(uuid,date,text,text,text,uuid,uuid[]) from public;
grant execute on function public.record_overseer_visit(uuid,date,text,text,text,uuid,uuid[]) to authenticated;

-- Notify eligible reviewers when a visit deletion is requested.
create or replace function public.notify_servant_visit_request()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.record_type = 'visit' and new.status = 'pending' then
    insert into public.user_notifications(recipient_id, title, message, href)
    select id, 'Visit deletion requested', 'A visit deletion request needs review.', '/settings'
    from public.profiles where role = 'ministerial_servant' and is_active and id is distinct from new.requested_by;
  end if;
  return new;
end $$;
drop trigger if exists notify_servant_visit_request on public.deletion_requests;
create trigger notify_servant_visit_request after insert on public.deletion_requests
for each row execute function public.notify_servant_visit_request();

notify pgrst, 'reload schema';
commit;
