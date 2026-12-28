-- Preserve the actual creation timestamp separately from the selected date.
alter table public.contacts add column if not exists date_recorded date;
update public.contacts set date_recorded = (created_at at time zone 'Asia/Manila')::date
where date_recorded is null;
alter table public.contacts alter column date_recorded set default current_date;
alter table public.contacts alter column date_recorded set not null;
notify pgrst, 'reload schema';
