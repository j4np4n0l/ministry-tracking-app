-- The active installation owner can apply congregation changes immediately.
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
  if exists(select 1 from public.congregation_settings where id = 1 and lower(congregation_name) = lower(cleaned)) then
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

-- Preserve the existing protection for People with visit history.
create or replace function public.delete_person_as_owner(p_person uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_admin() or not public.is_active_publisher()
    or not public.is_installation_owner(auth.uid()) then
    raise exception 'Installation owner required' using errcode = '42501';
  end if;
  perform 1 from public.contacts where id = p_person for update;
  if not found then raise exception 'Person not found'; end if;
  if exists(select 1 from public.visits where contact_id = p_person) then
    raise exception 'This person has visit records. Delete those first.';
  end if;
  delete from public.contacts where id = p_person;
end $$;
revoke all on function public.delete_person_as_owner(uuid) from public, anon;
grant execute on function public.delete_person_as_owner(uuid) to authenticated;

create or replace function public.log_owner_publisher_change(p_action text, p_id uuid, p_name text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_admin() or not public.is_active_publisher()
    or not public.is_installation_owner(auth.uid()) then
    raise exception 'Installation owner required' using errcode = '42501';
  end if;
  if p_action not in ('created','updated','deleted','changed group') then raise exception 'Invalid action'; end if;
  insert into public.activity_log(actor_id,actor_name,action,resource,record_id,subject_name)
    select id,full_name,p_action,'profiles',p_id::text,left(p_name,160) from public.profiles where id = auth.uid();
end $$;
revoke all on function public.log_owner_publisher_change(text,uuid,text) from public, anon;
grant execute on function public.log_owner_publisher_change(text,uuid,text) to authenticated;
notify pgrst, 'reload schema';
