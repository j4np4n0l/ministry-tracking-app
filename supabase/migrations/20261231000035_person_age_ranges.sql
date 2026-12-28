-- Keep legacy exact ages intact and store new selections separately.
alter table public.contacts add column if not exists age_range text;
alter table public.contacts drop constraint if exists contacts_age_range_check;
alter table public.contacts add constraint contacts_age_range_check check (
  age_range is null or age_range in ('18 and below','19-29','30-39','40-49','50-59','60-69','70 and above')
);
