insert into public.congregation_settings (id, congregation_name)
values (1, 'Congregation')
on conflict (id) do nothing;

-- Changes to the name must go through the approval functions.
revoke all on public.congregation_settings from authenticated;
grant select on public.congregation_settings to authenticated;
drop policy if exists "Admins can manage congregation settings" on public.congregation_settings;

create table if not exists public.congregation_name_requests (
  id uuid primary key default gen_random_uuid(),
  requested_name text not null check (length(trim(requested_name)) between 2 and 120),
  requested_by uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists congregation_name_one_pending_idx
  on public.congregation_name_requests ((1)) where status = 'pending';
alter table public.congregation_name_requests enable row level security;
revoke all on public.congregation_name_requests from authenticated;
grant select on public.congregation_name_requests to authenticated;
drop policy if exists "Admins can view congregation name requests" on public.congregation_name_requests;
create policy "Admins can view congregation name requests"
  on public.congregation_name_requests for select to authenticated
  using ((select public.is_admin()));

create or replace function public.request_congregation_name(new_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  cleaned text := regexp_replace(trim(new_name), '\s+', ' ', 'g');
begin
  if actor is null or not public.is_admin() then
    raise exception 'Only active admins can request a congregation name change.' using errcode = '42501';
  end if;
  if cleaned is null or length(cleaned) not between 2 and 120 then
    raise exception 'Enter a congregation name between 2 and 120 characters.' using errcode = '22023';
  end if;
  if exists (select 1 from public.congregation_settings where id = 1 and lower(congregation_name) = lower(cleaned)) then
    raise exception 'This is already the congregation name.' using errcode = '22023';
  end if;
  insert into public.congregation_name_requests (requested_name, requested_by)
  values (cleaned, actor);

  insert into public.user_notifications (recipient_id, title, message, href)
  select id, 'Congregation name approval', 'An admin requested a congregation name change.', '/settings'
  from public.profiles where role = 'admin' and is_active and id <> actor;
end;
$$;

create or replace function public.review_congregation_name_request(request_id uuid, decision text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  request_row public.congregation_name_requests%rowtype;
begin
  if actor is null or not public.is_admin() then
    raise exception 'Only active admins can review congregation name changes.' using errcode = '42501';
  end if;
  if decision is null or decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision.' using errcode = '22023';
  end if;
  select * into request_row from public.congregation_name_requests
  where id = request_id and status = 'pending' for update;
  if not found then
    raise exception 'This request is no longer pending.' using errcode = 'P0002';
  end if;
  if request_row.requested_by = actor then
    raise exception 'A different admin must review this request.' using errcode = '42501';
  end if;
  if decision = 'approved' then
    update public.congregation_settings set congregation_name = request_row.requested_name, updated_at = now() where id = 1;
    if not found then
      raise exception 'Congregation settings could not be found.' using errcode = 'P0002';
    end if;
  end if;
  update public.congregation_name_requests
  set status = decision, reviewed_by = actor, reviewed_at = now() where id = request_id;
  if request_row.requested_by is not null then
    insert into public.user_notifications (recipient_id, title, message, href)
    values (request_row.requested_by, 'Congregation name request reviewed',
      'Your congregation name change was ' || decision || '.', '/settings');
  end if;
end;
$$;

revoke all on function public.request_congregation_name(text) from public;
revoke all on function public.review_congregation_name_request(uuid, text) from public;
grant execute on function public.request_congregation_name(text) to authenticated;
grant execute on function public.review_congregation_name_request(uuid, text) to authenticated;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'congregation_settings') then
      alter publication supabase_realtime add table public.congregation_settings;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'congregation_name_requests') then
      alter publication supabase_realtime add table public.congregation_name_requests;
    end if;
  end if;
end;
$$;
notify pgrst, 'reload schema';
