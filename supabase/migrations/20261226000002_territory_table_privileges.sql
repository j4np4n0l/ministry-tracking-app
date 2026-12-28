-- Table grants allow authenticated requests to reach RLS.
-- The existing policies still restrict territory management to admins.
grant select, insert, update, delete on table public.territories to authenticated;
grant select, insert, update, delete on table public.territory_history to authenticated;
