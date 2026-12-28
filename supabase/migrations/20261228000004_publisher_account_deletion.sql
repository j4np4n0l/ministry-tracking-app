-- Keep ministry and audit records when an Auth account is permanently removed.
alter table public.contacts
  drop constraint if exists contacts_created_by_fkey,
  drop constraint if exists contacts_updated_by_fkey;
alter table public.contacts
  add constraint contacts_created_by_fkey foreign key (created_by) references public.profiles(id) on delete set null,
  add constraint contacts_updated_by_fkey foreign key (updated_by) references public.profiles(id) on delete set null;

alter table public.visits
  drop constraint if exists visits_created_by_fkey,
  drop constraint if exists visits_updated_by_fkey;
alter table public.visits
  add constraint visits_created_by_fkey foreign key (created_by) references public.profiles(id) on delete set null,
  add constraint visits_updated_by_fkey foreign key (updated_by) references public.profiles(id) on delete set null;

alter table public.deletion_requests
  alter column requested_by drop not null,
  drop constraint if exists deletion_requests_requested_by_fkey;
alter table public.deletion_requests
  add constraint deletion_requests_requested_by_fkey foreign key (requested_by) references public.profiles(id) on delete set null;

alter table public.territory_history
  alter column recorded_by drop not null,
  drop constraint if exists territory_history_recorded_by_fkey;
alter table public.territory_history
  add constraint territory_history_recorded_by_fkey foreign key (recorded_by) references public.profiles(id) on delete set null;

notify pgrst, 'reload schema';
