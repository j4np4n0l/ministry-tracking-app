-- Remove the retired notification system. Preserve requests, approvals,
-- feedback, personal entries and all other application records.
-- This permanently deletes historical notification rows.
begin;

-- These functions only generated notifications. Remove their triggers first.
do $cleanup$
declare t record;
begin
  for t in
    select n.nspname, c.relname, g.tgname
    from pg_trigger g
    join pg_class c on c.oid = g.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = g.tgfoid
    join pg_namespace pn on pn.oid = p.pronamespace
    where not g.tgisinternal and pn.nspname = 'public'
      and p.proname in ('notify_assigned_publisher_of_visit',
        'notify_approved_deletion_request', 'notify_approved_profile_change_request',
        'notify_sensitive_change_review', 'notify_sensitive_change_requested',
        'notify_servant_visit_request')
  loop
    execute format('drop trigger %I on %I.%I', t.tgname, t.nspname, t.relname);
  end loop;
end $cleanup$;

drop function if exists public.notify_assigned_publisher_of_visit();
drop function if exists public.notify_approved_deletion_request();
drop function if exists public.notify_approved_profile_change_request();
drop function if exists public.notify_sensitive_change_review();
drop function if exists public.notify_sensitive_change_requested();
drop function if exists public.notify_servant_visit_request();
drop function if exists public.sync_personal_reminders();

-- Some shared functions also perform real approval or feedback work.
-- Remove only their notification INSERT statements, retaining the rest.
do $cleanup$
declare fn record; definition text; rewritten text;
begin
  for fn in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.prosrc ~* $pattern$insert\s+into\s+public\.user_notifications\M$pattern$
  loop
    definition := pg_get_functiondef(fn.oid);
    rewritten := regexp_replace(definition,
      $pattern$insert\s+into\s+public\.user_notifications\M[^;]*;$pattern$, 'null;', 'gi');
    execute rewritten;
  end loop;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.prosrc ~* $pattern$\muser_notifications\M$pattern$) then
    raise exception 'Unexpected notification dependency. Review before removing storage.';
  end if;
end $cleanup$;

alter table if exists public.personal_entries drop column if exists notified_at;
-- No CASCADE: stop if an unexpected database object still depends on this table.
drop table if exists public.user_notifications;

commit;
notify pgrst, 'reload schema';
