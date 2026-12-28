-- Protect existing-photo compression from overwriting a newer upload.
create or replace function public.swap_profile_photo_if_current(p_user uuid, p_expected text, p_path text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare current_path text;
begin
  select photo_path into current_path from public.profiles where id = p_user and is_active for update;
  if not found or current_path is distinct from p_expected then return false; end if;
  perform public.swap_profile_photo(p_user, p_path);
  return true;
end $$;
revoke all on function public.swap_profile_photo_if_current(uuid,text,text) from public, anon, authenticated;
grant execute on function public.swap_profile_photo_if_current(uuid,text,text) to service_role;
notify pgrst, 'reload schema';
