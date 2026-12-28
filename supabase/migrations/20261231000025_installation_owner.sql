-- One protected account per independent installation.
create table if not exists public.installation_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references public.profiles(id) on delete restrict
);
alter table public.installation_owner enable row level security;
revoke all on public.installation_owner from anon, authenticated;

-- Configure the owner after creating the first elder in each installation.

create or replace function public.is_installation_owner(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.installation_owner where user_id = p_user);
$$;
revoke all on function public.is_installation_owner(uuid) from public, anon;
grant execute on function public.is_installation_owner(uuid) to authenticated, service_role;

create or replace function public.request_sensitive_change(p_action text, p_target uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare result uuid;
begin
  if not public.is_admin() or not public.is_active_publisher() then raise exception 'Active elder required'; end if;
  if p_action not in ('publisher.create','publisher.edit','publisher.delete','publisher.pin','publisher.group') then raise exception 'Invalid action'; end if;
  if p_action = 'publisher.create' and coalesce(p_payload->>'role','publisher') = 'admin'
     and not public.is_installation_owner(auth.uid()) then raise exception 'Only the installation owner can request elder accounts'; end if;
  insert into public.sensitive_change_requests(requested_by, action, target_id, payload)
  values (auth.uid(), p_action, p_target, coalesce(p_payload, '{}'::jsonb)) returning id into result;
  return result;
end $$;
revoke all on function public.request_sensitive_change(text,uuid,jsonb) from public, anon;
grant execute on function public.request_sensitive_change(text,uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
