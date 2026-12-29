create or replace function public.online_users() returns table(user_id uuid, full_name text, role text, last_seen timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_installation_owner(auth.uid())
    or not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.role::text = 'admin') then
    raise exception 'Super admin access required' using errcode = '42501';
  end if;
  return query select p.id, p.full_name::text, p.role::text, s.last_seen
  from public.user_presence s join public.profiles p on p.id = s.user_id
  where p.is_active and s.last_seen > now() - interval '2 minutes' order by s.last_seen desc;
end;
$$;
revoke all on function public.online_users() from public, anon;
grant execute on function public.online_users() to authenticated;
