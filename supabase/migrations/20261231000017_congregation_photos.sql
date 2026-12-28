-- Congregation photo and storage cleanup.
alter table public.congregation_settings add column if not exists photo_path text;
grant select (photo_path) on public.congregation_settings to authenticated;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('congregation-photos', 'congregation-photos', false, 5242880, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.congregation_photo_cleanup (
  path text primary key,
  created_at timestamptz not null default now()
);
alter table public.congregation_photo_cleanup enable row level security;
revoke all on public.congregation_photo_cleanup from anon, authenticated;
grant all on public.congregation_photo_cleanup to service_role;

create or replace function public.set_congregation_photo(p_path text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare previous text;
begin
  if not public.is_admin() then raise exception 'Active elder required' using errcode = '42501'; end if;
  if p_path is not null and p_path !~ '^logos/v1-[0-9a-f-]+[.]webp$' then raise exception 'Invalid photo path'; end if;
  if p_path is not null and (not exists(select 1 from storage.objects where bucket_id = 'congregation-photos' and name = p_path)
    or exists(select 1 from public.congregation_photo_cleanup where path = p_path)) then
    raise exception 'Photo does not exist or is pending cleanup';
  end if;
  select photo_path into previous from public.congregation_settings where id = 1 for update;
  if not found then raise exception 'Congregation settings not found'; end if;
  update public.congregation_settings set photo_path = p_path, updated_at = now() where id = 1;
  if previous is not null and previous is distinct from p_path then
    insert into public.congregation_photo_cleanup(path) values(previous) on conflict do nothing;
  end if;
end $$;
revoke all on function public.set_congregation_photo(text) from public;
grant execute on function public.set_congregation_photo(text) to authenticated;
notify pgrst, 'reload schema';
