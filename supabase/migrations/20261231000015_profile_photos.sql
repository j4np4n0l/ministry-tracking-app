-- Private profile photos and retryable storage cleanup.
alter table public.profiles add column if not exists photo_path text;
grant select (photo_path) on public.profiles to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.profile_photo_cleanup (
  path text primary key,
  owner_id uuid not null,
  created_at timestamptz not null default now()
);
alter table public.profile_photo_cleanup enable row level security;
revoke all on public.profile_photo_cleanup from anon, authenticated;
grant all on public.profile_photo_cleanup to service_role;

create or replace function public.swap_profile_photo(p_user uuid, p_path text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare previous text;
begin
  if p_path is not null and (p_path not like p_user::text || '/%' or p_path ~ '[.][.]') then
    raise exception 'Invalid photo path';
  end if;
  select photo_path into previous from public.profiles where id = p_user and is_active for update;
  if not found then raise exception 'Active account required'; end if;
  update public.profiles set photo_path = p_path where id = p_user;
  if previous is not null and previous is distinct from p_path then
    insert into public.profile_photo_cleanup(path, owner_id) values(previous, p_user) on conflict do nothing;
  end if;
end $$;
revoke all on function public.swap_profile_photo(uuid,text) from public, anon, authenticated;
grant execute on function public.swap_profile_photo(uuid,text) to service_role;
create or replace function public.queue_deleted_profile_photo()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.photo_path is not null then
    insert into public.profile_photo_cleanup(path, owner_id) values(old.photo_path, old.id) on conflict do nothing;
  end if;
  return old;
end $$;
drop trigger if exists queue_deleted_profile_photo on public.profiles;
create trigger queue_deleted_profile_photo before delete on public.profiles
for each row execute function public.queue_deleted_profile_photo();
notify pgrst, 'reload schema';
