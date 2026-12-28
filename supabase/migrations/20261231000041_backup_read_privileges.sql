-- Allow the server's service role to read application data for owner-only backups.
-- This does not grant access to browser roles or change RLS policies.
grant select on table
  public.audit_logs, public.cities, public.congregation_settings, public.contacts,
  public.deletion_requests, public.groups, public.profiles, public.territories,
  public.visits, public.visit_participants, public.territory_history,
  public.user_notifications, public.profile_change_requests, public.congregation_name_requests,
  public.sensitive_change_requests, public.activity_log, public.territory_assignment_requests,
  public.profile_photo_cleanup, public.congregation_photo_cleanup, public.live_locations,
  public.personal_entries, public.app_feedback, public.installation_owner,
  public.data_imports, public.data_import_people
to service_role;

notify pgrst, 'reload schema';
