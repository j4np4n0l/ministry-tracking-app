alter table public.profiles
  add column if not exists first_name text,
  add column if not exists last_name text;

alter table public.profile_change_requests
  add column if not exists requested_first_name text,
  add column if not exists requested_last_name text;

-- Existing full names have no recorded boundary. Use the last word as an
-- initial surname so people can correct multiword surnames in Edit profile.
update public.profiles
set first_name = case when trim(full_name) ~ '\s' then regexp_replace(trim(full_name), '\s+\S+$', '') else trim(full_name) end,
    last_name = case when trim(full_name) ~ '\s' then substring(trim(full_name) from '(\S+)$') else null end
where first_name is null and last_name is null;

update public.profile_change_requests
set requested_first_name = case when trim(requested_full_name) ~ '\s' then regexp_replace(trim(requested_full_name), '\s+\S+$', '') else trim(requested_full_name) end,
    requested_last_name = case when trim(requested_full_name) ~ '\s' then substring(trim(requested_full_name) from '(\S+)$') else null end
where requested_first_name is null and requested_last_name is null;

alter table public.profile_change_requests
  drop constraint if exists profile_change_request_name_parts_check;
alter table public.profile_change_requests
  add constraint profile_change_request_name_parts_check check (
    (requested_first_name is null and requested_last_name is null)
    or (
      requested_first_name is not null and requested_last_name is not null
      and length(trim(requested_first_name)) between 1 and 80
      and length(trim(requested_last_name)) between 1 and 80
      and requested_full_name = trim(requested_first_name) || ' ' || trim(requested_last_name)
    )
    or (requested_first_name is not null and requested_last_name is null)
  );

create or replace function public.save_approved_profile_name_parts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'pending' and new.status = 'approved'
     and new.requested_first_name is not null and new.requested_last_name is not null then
    update public.profiles
    set first_name = new.requested_first_name, last_name = new.requested_last_name
    where id = new.requested_by;
  end if;
  return new;
end;
$$;

drop trigger if exists profile_change_requests_save_name_parts on public.profile_change_requests;
create trigger profile_change_requests_save_name_parts
  after update of status on public.profile_change_requests
  for each row execute function public.save_approved_profile_name_parts();

create or replace function public.update_own_admin_profile_name_parts(first_value text, last_value text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if first_value is null or last_value is null
     or length(trim(first_value)) not between 1 and 80
     or length(trim(last_value)) not between 1 and 80 then
    raise exception 'Enter a valid first and last name.' using errcode = '22023';
  end if;
  perform public.update_own_admin_profile_name(trim(first_value) || ' ' || trim(last_value));
  update public.profiles
  set first_name = trim(first_value), last_name = trim(last_value)
  where id = auth.uid() and role = 'admin' and is_active;
end;
$$;

revoke all on function public.update_own_admin_profile_name_parts(text, text) from public;
grant execute on function public.update_own_admin_profile_name_parts(text, text) to authenticated;
notify pgrst, 'reload schema';
