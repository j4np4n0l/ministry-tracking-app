-- Allow changes in capitalization while retaining the existing approval rules.
create or replace function public.request_congregation_name(new_name text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare actor uuid := auth.uid(); cleaned text := regexp_replace(trim(new_name), '\s+', ' ', 'g');
begin
  if actor is null or not public.is_admin() or not public.is_active_publisher() then
    raise exception 'Only active elders can change the congregation name' using errcode = '42501';
  end if;
  if cleaned is null or length(cleaned) not between 2 and 120 then
    raise exception 'Enter a congregation name between 2 and 120 characters' using errcode = '22023';
  end if;
  if exists(select 1 from public.congregation_settings where id = 1 and congregation_name = cleaned) then
    raise exception 'This is already the congregation name' using errcode = '22023';
  end if;
  if public.is_installation_owner(actor) then
    update public.congregation_settings set congregation_name = cleaned, updated_at = now() where id = 1;
    if not found then raise exception 'Congregation settings could not be found'; end if;
    insert into public.congregation_name_requests(requested_name,requested_by,status,reviewed_by,reviewed_at)
      values(cleaned,actor,'approved',actor,now());
  else
    insert into public.congregation_name_requests(requested_name,requested_by) values(cleaned,actor);
  end if;
end $$;

notify pgrst, 'reload schema';
