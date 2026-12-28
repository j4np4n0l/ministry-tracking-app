-- Restore signed-in access while keeping activity private through RLS.
alter table public.activity_log enable row level security;
grant usage on schema public to authenticated;
grant execute on function public.is_admin() to authenticated;
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;

drop policy if exists activity_log_read on public.activity_log;
create policy activity_log_read on public.activity_log
  for select to authenticated
  using (actor_id = (select auth.uid()) or (select public.is_admin()));

notify pgrst, 'reload schema';
