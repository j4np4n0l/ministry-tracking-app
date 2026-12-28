alter table public.profiles
  add column if not exists pin_encrypted text;

notify pgrst, 'reload schema';
