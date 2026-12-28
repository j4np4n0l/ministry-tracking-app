alter table public.profiles add column if not exists font_preference text not null default 'geist'
  check (font_preference in ('geist', 'inter', 'roboto', 'open-sans', 'lato'));
grant update (font_preference) on public.profiles to authenticated;
notify pgrst, 'reload schema';
