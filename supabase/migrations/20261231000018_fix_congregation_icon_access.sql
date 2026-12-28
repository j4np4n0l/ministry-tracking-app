-- The public favicon endpoint needs the stored photo path.
-- Supabase service_role bypasses RLS but still needs table privileges.
grant select (id, photo_path) on public.congregation_settings to service_role;
notify pgrst, 'reload schema';
