alter table public.profiles drop constraint if exists profiles_font_preference_check;
update public.profiles set font_preference = 'geist'
where font_preference in ('inter', 'roboto', 'open-sans');
alter table public.profiles add constraint profiles_font_preference_check
  check (font_preference in ('geist', 'lato', 'playfair', 'dancing-script'));
notify pgrst, 'reload schema';
