-- Table grants allow authenticated requests to reach the existing RLS policies.
-- Group changes remain admin-only through the groups and profiles policies.
grant select, insert, update, delete on table public.groups to authenticated;
grant update on table public.profiles to authenticated;

notify pgrst, 'reload schema';
