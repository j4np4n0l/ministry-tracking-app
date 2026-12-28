-- Private notes and reminders for each active user.
create table if not exists public.personal_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  person_id uuid references public.contacts(id) on delete set null,
  kind text not null check (kind in ('note','reminder')),
  title text not null check (length(trim(title)) between 1 and 160),
  body text not null default '' check (length(body) <= 20000),
  entry_date date,
  reminder_at timestamptz,
  completed_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'reminder' or (entry_date is not null and reminder_at is not null))
);
create index if not exists personal_entries_owner_date_idx on public.personal_entries(owner_id, entry_date);
alter table public.personal_entries enable row level security;
revoke all on public.personal_entries from anon, authenticated;
grant select, insert, update, delete on public.personal_entries to authenticated;
drop policy if exists personal_entries_private on public.personal_entries;
create policy personal_entries_private on public.personal_entries for all to authenticated
using (owner_id = (select auth.uid()) and (select public.is_active_publisher()))
with check (owner_id = (select auth.uid()) and (select public.is_active_publisher()));

create or replace function public.sync_personal_reminders()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.personal_entries;
begin
  if not public.is_active_publisher() then return; end if;
  for r in select * from public.personal_entries
    where owner_id = auth.uid() and kind = 'reminder' and completed_at is null
      and notified_at is null and reminder_at <= now() for update skip locked
  loop
    insert into public.user_notifications(recipient_id, title, message, href)
    values(r.owner_id, 'Personal reminder', r.title, '/planner');
    update public.personal_entries set notified_at = now() where id = r.id;
  end loop;
end $$;
revoke all on function public.sync_personal_reminders() from public, anon;
grant execute on function public.sync_personal_reminders() to authenticated;
notify pgrst, 'reload schema';
