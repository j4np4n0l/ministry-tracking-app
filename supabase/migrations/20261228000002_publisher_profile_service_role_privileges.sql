-- Publisher account routes use the server-side service role to create profiles
-- and to assign a first login name when regenerating an existing publisher PIN.
grant select, insert, update on table public.profiles to service_role;

notify pgrst, 'reload schema';
