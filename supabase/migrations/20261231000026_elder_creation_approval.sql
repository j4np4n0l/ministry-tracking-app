-- Any active elder may request an elder account. A different elder must approve it.
create or replace function public.request_sensitive_change(p_action text, p_target uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare result uuid;
begin
  if not public.is_admin() or not public.is_active_publisher() then raise exception 'Active elder required'; end if;
  if p_action not in ('publisher.create','publisher.edit','publisher.delete','publisher.pin','publisher.group') then raise exception 'Invalid action'; end if;
  insert into public.sensitive_change_requests(requested_by, action, target_id, payload)
  values (auth.uid(), p_action, p_target, coalesce(p_payload, '{}'::jsonb)) returning id into result;
  return result;
end $$;
revoke all on function public.request_sensitive_change(text,uuid,jsonb) from public, anon;
grant execute on function public.request_sensitive_change(text,uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
