-- Preserve the last assigned name when the account is removed.
alter table public.contacts add column if not exists former_publisher_name text;

create or replace function public.remember_deleted_publisher()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.contacts set former_publisher_name = old.full_name
    where assigned_publisher_id = old.id;
  return old;
end $$;

drop trigger if exists remember_deleted_publisher on public.profiles;
create trigger remember_deleted_publisher before delete on public.profiles
for each row execute function public.remember_deleted_publisher();

create or replace function public.clear_former_publisher_on_assignment()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.assigned_publisher_id is not null then new.former_publisher_name := null; end if;
  return new;
end $$;
drop trigger if exists clear_former_publisher_on_assignment on public.contacts;
create trigger clear_former_publisher_on_assignment before insert or update of assigned_publisher_id on public.contacts
for each row execute function public.clear_former_publisher_on_assignment();
