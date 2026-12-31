-- Return a single filtered People page and global card totals.
create or replace function public.people_directory_page(
  p_page integer, p_search text, p_assignment text, p_study text, p_followup text, p_today date
) returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $fn$
declare result jsonb;
begin
  if not public.is_active_publisher() then raise exception 'Active account required' using errcode = '42501'; end if;
  if p_page is null or p_page < 1 or p_page > 100000 or length(coalesce(p_search,'')) > 200
    or p_assignment not in ('all','assigned','unassigned') or p_study not in ('all','yes','no')
    or p_followup not in ('all','needs-follow-up','not-due') or p_today is null then
    raise exception 'Invalid directory filters';
  end if;
  with base as (
    select c.id, c.contact_name, c.age, c.age_range, c.province, c.city, c.address,
      c.latitude, c.longitude, c.bible_study, c.interest_status, c.assigned_publisher_id,
      c.territory_id, c.created_at, c.date_recorded, c.former_publisher_name,
      v.last_visited,
      case when c.assigned_publisher_id is not null then coalesce(p.full_name, 'Publisher unavailable')
        when c.former_publisher_name is not null and c.former_publisher_name <> '' then c.former_publisher_name || ' (Former Publisher)'
        else 'Unassigned' end as publisher_name,
      case when p.is_active then p.id else null end as publisher_link_id,
      (c.interest_status is distinct from 'not_interested' and
       coalesce(v.last_visited, c.date_recorded, c.created_at::date) <= (p_today - interval '2 months')::date) as due
    from public.contacts c
    left join public.profiles p on p.id = c.assigned_publisher_id and p.role <> 'circuit_overseer'
    left join lateral (select max(date_visited) as last_visited from public.visits where contact_id = c.id) v on true
    where not c.is_archived
  ), filtered as (
    select * from base where
      (p_assignment = 'all' or (p_assignment = 'assigned' and assigned_publisher_id is not null)
       or (p_assignment = 'unassigned' and assigned_publisher_id is null))
      and (p_study = 'all' or (p_study = 'yes' and bible_study) or (p_study = 'no' and not bible_study))
      and (p_followup = 'all' or (p_followup = 'needs-follow-up' and due) or (p_followup = 'not-due' and not due))
      and (coalesce(trim(p_search),'') = '' or exists (
        select 1 from unnest(array[contact_name, city, province, address, publisher_name]) as s(value)
        where strpos(lower(coalesce(s.value,'')), lower(trim(p_search))) > 0
      ))
  ), page as (
    select * from filtered order by coalesce(date_recorded, created_at::date) desc, created_at desc, id desc
    limit 20 offset (p_page - 1) * 20
  )
  select jsonb_build_object(
    'contacts', coalesce((select jsonb_agg(to_jsonb(p) - 'due' order by coalesce(p.date_recorded, p.created_at::date) desc, p.created_at desc, p.id desc) from page p), '[]'::jsonb),
    'total', (select count(*) from filtered),
    'stats', jsonb_build_object('people', (select count(*) from base),
      'studies', (select count(*) from base where bible_study),
      'unassigned', (select count(*) from base where assigned_publisher_id is null),
      'due', (select count(*) from base where due))
  ) into result;
  return result;
end $fn$;
revoke all on function public.people_directory_page(integer,text,text,text,text,date) from public, anon;
grant execute on function public.people_directory_page(integer,text,text,text,text,date) to authenticated;
notify pgrst, 'reload schema';
