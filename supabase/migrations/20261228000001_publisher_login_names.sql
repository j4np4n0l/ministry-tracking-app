alter table public.profiles
  add column if not exists login_name text;

create unique index if not exists profiles_login_name_lower_uidx
  on public.profiles (lower(login_name))
  where login_name is not null;

notify pgrst, 'reload schema';
