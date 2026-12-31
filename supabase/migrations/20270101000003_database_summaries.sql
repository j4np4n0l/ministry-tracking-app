-- All summaries run as the signed-in caller and respect existing RLS policies.
create index if not exists visits_report_date_contact_idx on public.visits(date_visited, contact_id);
create index if not exists visits_report_contact_date_idx on public.visits(contact_id, date_visited desc);
create index if not exists visit_participants_report_visit_idx on public.visit_participants(visit_id, publisher_id);
create index if not exists contacts_report_assigned_idx on public.contacts(assigned_publisher_id) where not is_archived;
create index if not exists territory_history_report_date_idx on public.territory_history(worked_at, territory_id);

create or replace function public.ministry_report_summary(
  p_from date, p_to date, p_today date, p_city text default null
) returns jsonb language plpgsql stable security invoker
set search_path = public, pg_temp as $fn$
declare result jsonb;
begin
  if not public.is_active_publisher() then raise exception 'Active account required' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_today is null or p_from > p_to or p_to > p_today or p_to - p_from > 365 then
    raise exception 'Invalid report dates';
  end if;
  with people as (
    select c.* from public.contacts c
    where p_city is null or coalesce(nullif(lower(trim(c.city)), ''), '__unknown') = p_city
  ), visible_visits as (
    select v.* from public.visits v join people c on c.id = v.contact_id
  ), period_visits as (
    select * from visible_visits where date_visited between p_from and p_to
  ), latest as (
    select contact_id, max(date_visited) as last_visited from visible_visits
    where date_visited <= p_today group by contact_id
  ), overdue as (
    select c.id, c.contact_name, l.last_visited,
      coalesce(l.last_visited, c.date_recorded, c.created_at::date) as ref_date
    from people c left join latest l on l.contact_id = c.id
    where not c.is_archived and c.interest_status is distinct from 'not_interested'
      and coalesce(l.last_visited, c.date_recorded, c.created_at::date) <= (p_today - interval '2 months')::date
  ), followups as (
    select *, case when ref_date <= (p_today - interval '12 months')::date then 'red'
      when ref_date <= (p_today - interval '6 months')::date then 'orange' else 'yellow' end as color
    from overdue order by case when ref_date <= (p_today - interval '12 months')::date then 0
      when ref_date <= (p_today - interval '6 months')::date then 1 else 2 end, ref_date, id limit 12
  ), territories as (
    select t.* from public.territories t left join public.cities c on c.id = t.city_id
    where p_city is null or coalesce(nullif(lower(trim(c.name)), ''), '__unknown') = p_city
  ), worked as (
    select distinct h.territory_id, h.action from public.territory_history h
    join territories t on t.id = h.territory_id
    where h.worked_at between p_from and p_to and h.action in ('worked', 'completed')
  ), activity as (
    select id as visit_id, created_by as publisher_id from period_visits where created_by is not null
    union
    select v.id, p.publisher_id from period_visits v join public.visit_participants p on p.visit_id = v.id
    where p.publisher_id is not null
  ), counts as (
    select publisher_id, count(*) as visits from activity group by publisher_id
  ), assigned as (
    select assigned_publisher_id as id, count(*) as total from people
    where not is_archived and assigned_publisher_id is not null group by assigned_publisher_id
  ), publishers as (
    select p.id, p.full_name, coalesce(a.visits, 0) as visits, coalesce(c.total, 0) as assigned
    from public.profiles p left join counts a on a.publisher_id = p.id
    left join assigned c on c.id = p.id
    where p.role <> 'circuit_overseer' and (p.is_active or coalesce(a.visits, 0) > 0)
  ), trend as (
    select date_visited as day, count(*) as total from period_visits group by date_visited
  ), cities as (
    select name, coalesce(nullif(lower(trim(name)), ''), '__unknown') as key from public.cities
    union
    select coalesce(nullif(trim(city), ''), 'Unspecified'), coalesce(nullif(lower(trim(city)), ''), '__unknown') from public.contacts
  )
  select jsonb_build_object(
    'visits', (select count(*) from period_visits),
    'previous', (select count(*) from visible_visits where date_visited >= p_from - (p_to - p_from + 1) and date_visited < p_from),
    'peopleVisited', (select count(distinct contact_id) from period_visits),
    'bibleVisited', (select count(*) from people c where not c.is_archived and c.bible_study and exists (select 1 from period_visits v where v.contact_id = c.id)),
    'followupCount', (select count(*) from overdue),
    'followups', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'contact_name', contact_name, 'lastVisited', last_visited, 'color', color)
      order by case color when 'red' then 0 when 'orange' then 1 else 2 end, ref_date, id) from followups), '[]'::jsonb),
    'worked', (select count(distinct territory_id) from worked),
    'completed', (select count(distinct territory_id) from worked where action = 'completed'),
    'statuses', coalesce((select jsonb_object_agg(status, total) from (select status, count(*) total from territories group by status) s), '{}'::jsonb),
    'publishers', coalesce((select jsonb_agg(to_jsonb(p) order by visits desc, full_name, id) from publishers p), '[]'::jsonb),
    'trend', coalesce((select jsonb_agg(to_jsonb(t) order by day) from trend t), '[]'::jsonb),
    'cities', coalesce((select jsonb_agg(to_jsonb(c) order by name) from cities c), '[]'::jsonb)
  ) into result;
  return result;
end $fn$;

create or replace function public.dashboard_followup_count(p_today date)
returns bigint language plpgsql stable security invoker set search_path = public, pg_temp as $fn$
begin
  if not public.is_active_publisher() then raise exception 'Active account required' using errcode = '42501'; end if;
  return (select count(*) from public.contacts c
    left join lateral (select max(v.date_visited) as last_visited from public.visits v
      where v.contact_id = c.id and v.date_visited <= p_today) v on true
    where not c.is_archived and c.interest_status is distinct from 'not_interested'
      and coalesce(v.last_visited, c.date_recorded, c.created_at::date) <= (p_today - interval '2 months')::date);
end $fn$;

create or replace function public.publisher_activity_counts(p_since date)
returns table(publisher_id uuid, assigned_people bigint, visits_last_30_days bigint)
language plpgsql stable security invoker set search_path = public, pg_temp as $fn$
begin
  if not public.is_active_publisher() then raise exception 'Active account required' using errcode = '42501'; end if;
  return query
    with assigned as (
      select c.assigned_publisher_id as id, count(*) as total from public.contacts c
      where not c.is_archived and c.assigned_publisher_id is not null group by c.assigned_publisher_id
    ), recent as (
      select v.id, v.assigned_publisher_id from public.visits v where v.date_visited >= p_since
    ), links as (
      select id as visit_id, assigned_publisher_id as id from recent where assigned_publisher_id is not null
      union
      select v.id, p.publisher_id from recent v join public.visit_participants p on p.visit_id = v.id
      where p.publisher_id is not null
    ), activity as (select l.id, count(*) total from links l group by l.id)
    select p.id, coalesce(a.total, 0), coalesce(v.total, 0) from public.profiles p
    left join assigned a on a.id = p.id left join activity v on v.id = p.id where p.is_active;
end $fn$;

revoke all on function public.ministry_report_summary(date,date,date,text),
  public.dashboard_followup_count(date), public.publisher_activity_counts(date) from public, anon;
grant execute on function public.ministry_report_summary(date,date,date,text),
  public.dashboard_followup_count(date), public.publisher_activity_counts(date) to authenticated;
notify pgrst, 'reload schema';

create or replace function public.dashboard_monthly_visits(p_start date, p_end date)
returns table(month date, total bigint) language plpgsql stable security invoker
set search_path = public, pg_temp as $fn$
begin
  if not public.is_active_publisher() then raise exception 'Active account required' using errcode = '42501'; end if;
  if p_start is null or p_end is null or p_end <= p_start or p_end - p_start > 190 then raise exception 'Invalid date range'; end if;
  return query select date_trunc('month', v.date_visited)::date, count(*)
    from public.visits v where v.date_visited >= p_start and v.date_visited < p_end
    group by 1 order by 1;
end $fn$;

create or replace function public.group_territory_counts()
returns table(group_id uuid, total bigint) language plpgsql stable security invoker
set search_path = public, pg_temp as $fn$
begin
  if not public.is_active_publisher() then raise exception 'Active account required' using errcode = '42501'; end if;
  return query select t.group_id, count(*) from public.territories t
    where t.group_id is not null group by t.group_id;
end $fn$;
revoke all on function public.dashboard_monthly_visits(date,date), public.group_territory_counts() from public, anon;
grant execute on function public.dashboard_monthly_visits(date,date), public.group_territory_counts() to authenticated;
notify pgrst, 'reload schema';
