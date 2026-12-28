create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  href text not null default '/settings',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists user_notifications_recipient_created_idx
  on public.user_notifications (recipient_id, created_at desc);

alter table public.user_notifications enable row level security;
grant select on public.user_notifications to authenticated;
grant update (read_at) on public.user_notifications to authenticated;

drop policy if exists "Users can view own notifications" on public.user_notifications;
create policy "Users can view own notifications"
  on public.user_notifications for select to authenticated
  using (recipient_id = (select auth.uid()));

drop policy if exists "Users can mark own notifications read" on public.user_notifications;
create policy "Users can mark own notifications read"
  on public.user_notifications for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

create table if not exists public.profile_change_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles(id) on delete cascade,
  requested_full_name text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists profile_change_requests_one_pending_per_user_idx
  on public.profile_change_requests (requested_by) where status = 'pending';
create index if not exists profile_change_requests_status_created_idx
  on public.profile_change_requests (status, created_at desc);

alter table public.profile_change_requests enable row level security;
grant select, insert on public.profile_change_requests to authenticated;

drop policy if exists "Users can view own profile change requests and admins can view all" on public.profile_change_requests;
create policy "Users can view own profile change requests and admins can view all"
  on public.profile_change_requests for select to authenticated
  using (requested_by = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "Active publishers can request own profile changes" on public.profile_change_requests;
create policy "Active publishers can request own profile changes"
  on public.profile_change_requests for insert to authenticated
  with check (
    requested_by = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and (select public.is_active_publisher())
    and (select public.current_user_role()) = 'publisher'
    and length(trim(requested_full_name)) between 2 and 161
  );

create or replace function public.notify_assigned_publisher_of_visit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_id uuid;
  person_name text;
begin
  select c.assigned_publisher_id, c.contact_name
    into assigned_id, person_name
  from public.contacts c
  where c.id = new.contact_id;

  if assigned_id is not null and assigned_id is distinct from new.created_by then
    insert into public.user_notifications (recipient_id, title, message, href)
    values (
      assigned_id,
      'New visit recorded',
      'A visit was added for ' || coalesce(person_name, 'a person assigned to you') || '.',
      '/visits'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists visits_notify_assigned_publisher on public.visits;
create trigger visits_notify_assigned_publisher
  after insert on public.visits
  for each row execute function public.notify_assigned_publisher_of_visit();

create or replace function public.notify_approved_deletion_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  description text;
begin
  if old.status = 'pending' and new.status = 'approved' and new.requested_by is not null then
    description := case new.record_type
      when 'contact' then 'Your request to delete a person record was approved.'
      when 'visit' then 'Your request to delete a visit record was approved.'
      else 'Your deletion request was approved.'
    end;
    insert into public.user_notifications (recipient_id, title, message, href)
    values (new.requested_by, 'Deletion request approved', description, '/settings');
  end if;
  return new;
end;
$$;

drop trigger if exists deletion_requests_notify_approved on public.deletion_requests;
create trigger deletion_requests_notify_approved
  after update of status on public.deletion_requests
  for each row execute function public.notify_approved_deletion_request();

create or replace function public.review_profile_change_request(request_id uuid, decision text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  request_row public.profile_change_requests%rowtype;
  reviewer uuid := auth.uid();
begin
  if reviewer is null or not public.is_admin() then
    raise exception 'Only an administrator can review profile changes.' using errcode = '42501';
  end if;
  if decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision.' using errcode = '22023';
  end if;

  select * into request_row
  from public.profile_change_requests
  where id = request_id and status = 'pending'
  for update;
  if not found then
    raise exception 'This profile change request is no longer pending.' using errcode = 'P0002';
  end if;
  if reviewer = request_row.requested_by then
    raise exception 'You cannot approve your own profile change request.' using errcode = '42501';
  end if;

  if decision = 'approved' then
    if exists (
      select 1 from public.profiles p
      where p.id <> request_row.requested_by
        and lower(trim(p.full_name)) = lower(trim(request_row.requested_full_name))
    ) then
      raise exception 'Another publisher already has that name.' using errcode = '23505';
    end if;
    update public.profiles
    set full_name = trim(request_row.requested_full_name), updated_at = now()
    where id = request_row.requested_by;
  end if;

  update public.profile_change_requests
  set status = decision, reviewed_by = reviewer, reviewed_at = now()
  where id = request_id;
end;
$$;

revoke all on function public.review_profile_change_request(uuid, text) from public;
grant execute on function public.review_profile_change_request(uuid, text) to authenticated;

create or replace function public.update_own_admin_profile_name(new_full_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not public.is_admin() then
    raise exception 'Only an active admin can update an admin profile directly.' using errcode = '42501';
  end if;
  if length(trim(new_full_name)) not between 2 and 161 then
    raise exception 'Enter a valid first and last name.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.profiles p
    where p.id <> actor and lower(trim(p.full_name)) = lower(trim(new_full_name))
  ) then
    raise exception 'Another publisher already has that name.' using errcode = '23505';
  end if;

  update public.profiles
  set full_name = trim(new_full_name), updated_at = now()
  where id = actor and role = 'admin' and is_active;
  if not found then
    raise exception 'The active admin profile could not be found.' using errcode = 'P0002';
  end if;

  delete from public.profile_change_requests
  where requested_by = actor and status = 'pending';
end;
$$;

revoke all on function public.update_own_admin_profile_name(text) from public;
grant execute on function public.update_own_admin_profile_name(text) to authenticated;

create or replace function public.notify_approved_profile_change_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'pending' and new.status = 'approved' then
    insert into public.user_notifications (recipient_id, title, message, href)
    values (new.requested_by, 'Profile change approved', 'Your profile name change was approved.', '/settings');
  end if;
  return new;
end;
$$;

drop trigger if exists profile_change_requests_notify_approved on public.profile_change_requests;
create trigger profile_change_requests_notify_approved
  after update of status on public.profile_change_requests
  for each row execute function public.notify_approved_profile_change_request();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_notifications'
    ) then
    alter publication supabase_realtime add table public.user_notifications;
  end if;
end;
$$;
