-- Map overview returns one marker per assigned territory. Unassigned locations
-- are grouped in small geographic cells. Detailed locations are viewport-limited.
create or replace function public.people_map_data(
  p_search text, p_assignment text, p_study text, p_followup text, p_today date,
  p_detail boolean default false, p_south double precision default null,
  p_west double precision default null, p_north double precision default null,
  p_east double precision default null
) returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $fn$
declare result jsonb;
begin
  if not public.is_active_publisher() then raise exception 'Active account required' using errcode = '42501'; end if;
  if length(coalesce(p_search,'')) > 200 or p_today is null
    or p_assignment is null or p_assignment not in ('all','assigned','unassigned')
    or p_study is null or p_study not in ('all','yes','no')
    or p_followup is null or p_followup not in ('all','needs-follow-up','not-due') then
    raise exception 'Invalid map filters';
  end if;
  if p_detail and (p_south is null or p_west is null or p_north is null or p_east is null
    or p_south < -90 or p_north > 90 or p_south > p_north
    or p_west < -180 or p_east > 180 or p_west > p_east) then
    raise exception 'Invalid map bounds';
  end if;
  with base as (
    select c.id, c.contact_name, c.city, c.latitude::double precision as lat,
      c.longitude::double precision as lng, c.territory_id, c.bible_study,
      c.interest_status, c.created_at, c.date_recorded, v.last_visited,
      c.assigned_publisher_id, c.address, c.province,
      coalesce(p.full_name, c.former_publisher_name, 'Unassigned') as publisher_name
    from public.contacts c
    left join public.profiles p on p.id = c.assigned_publisher_id and p.role <> 'circuit_overseer'
    left join lateral (select max(date_visited) as last_visited from public.visits where contact_id = c.id) v on true
    where not c.is_archived and c.latitude between -90 and 90 and c.longitude between -180 and 180
      and (not p_detail or (c.latitude between p_south and p_north and c.longitude between p_west and p_east))
  ), classified as (
    select *, case
      when interest_status = 'not_interested' then 'gray'
      when coalesce(last_visited,date_recorded,created_at::date) <= (p_today - interval '12 months')::date then 'red'
      when coalesce(last_visited,date_recorded,created_at::date) <= (p_today - interval '6 months')::date then 'orange'
      when coalesce(last_visited,date_recorded,created_at::date) <= (p_today - interval '2 months')::date then 'yellow'
      when bible_study then 'green' else 'blue' end as color
    from base where
      (p_assignment = 'all' or (p_assignment = 'assigned' and assigned_publisher_id is not null)
        or (p_assignment = 'unassigned' and assigned_publisher_id is null))
      and (p_study = 'all' or (p_study = 'yes' and bible_study) or (p_study = 'no' and not bible_study))
      and (coalesce(trim(p_search),'') = '' or exists (
        select 1 from unnest(array[contact_name,city,province,address,publisher_name]) s(value)
        where strpos(lower(coalesce(s.value,'')),lower(trim(p_search))) > 0))
  ), filtered as (
    select * from classified where p_followup = 'all'
      or (p_followup = 'needs-follow-up' and color in ('yellow','orange','red'))
      or (p_followup = 'not-due' and color not in ('yellow','orange','red'))
  ), limited as (
    select * from filtered order by id limit 501
  ), mode as (
    select p_detail and (select count(*) from limited) <= 500 as detail
  ), bucketed as (
    select *, case when p_detail then
      'grid:' || round(lat::numeric,3)::text || ':' || round(lng::numeric,3)::text
      when territory_id is not null then 'territory:' || territory_id::text
      else 'grid:' || round(lat::numeric,2)::text || ':' || round(lng::numeric,2)::text end as bucket
    from filtered
  ), colors as (
    select bucket, color, count(*) as n, avg(lat) as lat, avg(lng) as lng,
      max(territory_id::text) as territory_id
    from bucketed group by bucket, color
  ), clusters as (
    select bucket, sum(n) as count, sum(lat*n)/sum(n) as lat, sum(lng*n)/sum(n) as lng,
      max(territory_id) as territory_id,
      (array_agg(color order by n desc, array_position(array['red','orange','yellow','green','blue','gray'],color)))[1] as color
    from colors group by bucket
  )
  select jsonb_build_object(
    'detail', (select detail from mode),
    'bounds', (select case when count(*) > 0 then jsonb_build_object(
      'south',min(lat),'west',min(lng),'north',max(lat),'east',max(lng)) else null end from filtered),
    'people', case when (select detail from mode) then coalesce((
      select jsonb_agg(jsonb_build_object('id',id,'contact_name',contact_name,'city',city,
        'latitude',lat,'longitude',lng,'territory_id',territory_id,'bible_study',bible_study,
        'interest_status',interest_status,'created_at',created_at,'date_recorded',date_recorded,'last_visited',last_visited))
      from limited), '[]'::jsonb) else '[]'::jsonb end,
    'clusters', case when (select detail from mode) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('key',bucket,'latitude',lat,'longitude',lng,
        'territory_id',case when bucket like 'territory:%' then territory_id else null end,
        'count',count,'color',color)) from clusters), '[]'::jsonb) end,
    'territories', case when p_detail then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'boundary_geojson',boundary_geojson) order by name)
      from public.territories), '[]'::jsonb) end
  ) into result;
  return result;
end $fn$;
revoke all on function public.people_map_data(text,text,text,text,date,boolean,double precision,double precision,double precision,double precision) from public, anon;
grant execute on function public.people_map_data(text,text,text,text,date,boolean,double precision,double precision,double precision,double precision) to authenticated;
notify pgrst, 'reload schema';
