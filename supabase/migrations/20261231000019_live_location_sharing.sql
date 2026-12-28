-- Only the latest explicitly shared location is stored.
create table if not exists public.live_locations (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  session_id uuid not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.live_locations enable row level security;
revoke all on public.live_locations from anon, authenticated;
grant select on public.live_locations to authenticated;
create policy live_locations_read on public.live_locations for select to authenticated
using ((select public.is_active_publisher()) and expires_at > now());

create or replace function public.share_live_location(p_session uuid, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_active_publisher() or p_session is null or p_lat is null or p_lng is null
    or not (p_lat between -90 and 90 and p_lng between -180 and 180) then
    raise exception 'Active account and valid coordinates required' using errcode = '42501';
  end if;
  delete from public.live_locations where expires_at <= now();
  insert into public.live_locations(user_id, session_id, latitude, longitude, updated_at, expires_at)
  values(auth.uid(), p_session, p_lat, p_lng, now(), now() + interval '90 seconds')
  on conflict(user_id) do update set session_id = excluded.session_id, latitude = excluded.latitude,
    longitude = excluded.longitude, updated_at = excluded.updated_at, expires_at = excluded.expires_at
    where live_locations.session_id = excluded.session_id or live_locations.expires_at <= now();
  if not found then raise exception 'Location is already being shared in another tab'; end if;
end $$;

create or replace function public.stop_live_location(p_session uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.live_locations where user_id = auth.uid() and session_id = p_session;
end $$;

create or replace function public.list_live_locations()
returns table(user_id uuid, full_name text, photo_path text, latitude double precision, longitude double precision, updated_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_active_publisher() then raise exception 'Active account required' using errcode = '42501'; end if;
  delete from public.live_locations l where l.expires_at <= now();
  return query select l.user_id, p.full_name, p.photo_path, l.latitude, l.longitude, l.updated_at
    from public.live_locations l join public.profiles p on p.id = l.user_id
    where p.is_active and l.expires_at > now();
end $$;
revoke all on function public.share_live_location(uuid,double precision,double precision), public.stop_live_location(uuid), public.list_live_locations() from public, anon;
grant execute on function public.share_live_location(uuid,double precision,double precision), public.stop_live_location(uuid), public.list_live_locations() to authenticated;
do $$
begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'live_locations') then
    alter publication supabase_realtime add table public.live_locations;
  end if;
end $$;
notify pgrst, 'reload schema';
