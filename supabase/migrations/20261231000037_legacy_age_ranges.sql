-- Preserve the original AppSheet ranges when they differ from the new choices.
alter table public.contacts drop constraint if exists contacts_age_range_check;
alter table public.contacts add constraint contacts_age_range_check check (
  age_range is null or age_range in (
    '18 and below','19-29','30-39','40-49','50-59','60-69','70 and above',
    '13 below','14-19','20-29','60 above'
  )
);
create or replace function public.repair_import_age_ranges(
  p_actor uuid, p_batch uuid, p_people jsonb, p_apply boolean default false
) returns jsonb language plpgsql security definer
set search_path = public, pg_temp set statement_timeout = '120s' as $$
declare total integer;
begin
  if not public.is_installation_owner(p_actor) or not exists (
    select 1 from public.profiles where id = p_actor and role = 'admin' and is_active
  ) then raise exception 'Installation owner required' using errcode = '42501'; end if;
  if not exists (select 1 from public.data_imports where id = p_batch and source = 'appsheet' and status = 'approved')
    or jsonb_typeof(p_people) <> 'array' or jsonb_array_length(p_people) > 10000 then
    raise exception 'Invalid import';
  end if;
  select count(*) into total
  from jsonb_to_recordset(p_people) as p(key text, age_range text)
  join public.data_import_people m on m.import_id = p_batch and m.source_key = p.key
  join public.contacts c on c.id = m.contact_id
  where c.age_range is null and c.age is null and p.age_range in (
    '18 and below','19-29','30-39','40-49','50-59','60-69','70 and above',
    '13 below','14-19','20-29','60 above'
  );
  if p_apply then
    perform set_config('app.bulk_import','on',true);
    update public.contacts c set age_range = p.age_range
    from jsonb_to_recordset(p_people) as p(key text, age_range text)
    join public.data_import_people m on m.import_id = p_batch and m.source_key = p.key
    where c.id = m.contact_id and c.age_range is null and c.age is null and p.age_range in (
      '18 and below','19-29','30-39','40-49','50-59','60-69','70 and above',
      '13 below','14-19','20-29','60 above'
    );
    perform set_config('app.bulk_import','off',true);
  end if;
  return jsonb_build_object('count',total,'applied',p_apply);
end $$;
revoke all on function public.repair_import_age_ranges(uuid,uuid,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.repair_import_age_ranges(uuid,uuid,jsonb,boolean) to service_role;
