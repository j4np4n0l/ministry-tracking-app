create table if not exists public.user_presence (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_seen timestamptz not null default now()
);
alter table public.user_presence enable row level security;
revoke all on public.user_presence from anon, authenticated;

create or replace function public.touch_user_presence() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and is_active) then return; end if;
  insert into public.user_presence(user_id, last_seen) values (auth.uid(), now())
  on conflict (user_id) do update set last_seen = excluded.last_seen;
end;
$$;

create or replace function public.online_users() returns table(user_id uuid, full_name text, role text, last_seen timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_installation_owner(auth.uid())
    or not exists (select 1 from public.profiles where id = auth.uid() and is_active and role::text = 'admin') then
    raise exception 'Super admin access required' using errcode = '42501';
  end if;
  return query select p.id, p.full_name::text, p.role::text, s.last_seen
  from public.user_presence s join public.profiles p on p.id = s.user_id
  where p.is_active and s.last_seen > now() - interval '2 minutes' order by s.last_seen desc;
end;
$$;
revoke all on function public.touch_user_presence() from public, anon;
revoke all on function public.online_users() from public, anon;
grant execute on function public.touch_user_presence() to authenticated;
grant execute on function public.online_users() to authenticated;

create or replace function public.clear_user_presence() returns void
language sql security definer set search_path = public as $$
  delete from public.user_presence where user_id = auth.uid();
$$;
revoke all on function public.clear_user_presence() from public, anon;
grant execute on function public.clear_user_presence() to authenticated;
