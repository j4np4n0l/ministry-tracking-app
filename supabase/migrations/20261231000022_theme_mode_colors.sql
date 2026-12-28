alter table public.profiles add column if not exists light_accent_color text
  check (light_accent_color is null or light_accent_color ~ '^#[0-9A-Fa-f]{6}$');
alter table public.profiles add column if not exists dark_accent_color text
  check (dark_accent_color is null or dark_accent_color ~ '^#[0-9A-Fa-f]{6}$');
grant update (light_accent_color, dark_accent_color) on public.profiles to authenticated;
notify pgrst, 'reload schema';
