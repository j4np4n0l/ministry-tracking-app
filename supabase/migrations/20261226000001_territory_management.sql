alter table public.territories
  add column description text,
  add column assigned_publisher_id uuid references public.profiles(id) on delete set null,
  add column status text not null default 'available',
  add column boundary_geojson jsonb;

update public.territories
set status = 'assigned'
where group_id is not null;

alter table public.territories
  add constraint territories_status_check
    check (status in ('available', 'assigned', 'completed')),
  add constraint territories_single_assignee_check
    check (group_id is null or assigned_publisher_id is null),
  add constraint territories_boundary_geojson_object_check
    check (boundary_geojson is null or jsonb_typeof(boundary_geojson) = 'object');

alter table public.contacts
  add column territory_id uuid references public.territories(id) on delete set null;

create index territories_status_idx on public.territories(status);
create index territories_assigned_publisher_id_idx on public.territories(assigned_publisher_id);
create index contacts_territory_id_idx on public.contacts(territory_id);

create table public.territory_history (
  id uuid primary key default gen_random_uuid(),
  territory_id uuid not null references public.territories(id) on delete cascade,
  action text not null check (action in ('assigned', 'worked', 'completed', 'made_available')),
  publisher_id uuid references public.profiles(id) on delete set null,
  group_id uuid references public.groups(id) on delete set null,
  worked_at date not null default current_date,
  notes text,
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index territory_history_territory_date_idx
  on public.territory_history(territory_id, worked_at desc, created_at desc);

alter table public.territory_history enable row level security;

create policy "Active publishers can view territory history"
  on public.territory_history for select to authenticated
  using ((select public.is_active_publisher()));

create policy "Active publishers can record territory history"
  on public.territory_history for insert to authenticated
  with check (
    (select public.is_active_publisher())
    and recorded_by = (select auth.uid())
  );

create policy "Admins can manage territory history"
  on public.territory_history to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

notify pgrst, 'reload schema';
