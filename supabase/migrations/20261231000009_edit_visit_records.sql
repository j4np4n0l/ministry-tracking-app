-- Edit a visit and its linked publishers together.
create or replace function public.edit_visit_record(
  p_visit_id uuid, p_date date, p_topic text, p_bible_text text,
  p_remarks text, p_participants uuid[]
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare original public.visits%rowtype;
begin
  if auth.uid() is null or not public.is_active_publisher() then
    raise exception 'Active account required' using errcode = '42501';
  end if;
  if p_date is null then raise exception 'Visit date is required'; end if;
  select * into original from public.visits where id = p_visit_id for update;
  if not found then raise exception 'Visit not found'; end if;
  if exists (select 1 from unnest(coalesce(p_participants, '{}'::uuid[])) as x(id)
    left join public.profiles p on p.id = x.id where p.id is null) then
    raise exception 'A selected publisher was not found';
  end if;
  update public.visits set date_visited = p_date, topic = nullif(trim(p_topic), ''),
    bible_text = nullif(trim(p_bible_text), ''), remarks = nullif(trim(p_remarks), ''),
    updated_by = auth.uid(), updated_at = now() where id = p_visit_id;

  -- Keep historical free-text participants and the original creator.
  delete from public.visit_participants where visit_id = p_visit_id and publisher_id is not null
    and not (publisher_id = any(coalesce(p_participants, '{}'::uuid[])));
  insert into public.visit_participants(visit_id, publisher_id, participant_name)
    select p_visit_id, p.id, p.full_name from public.profiles p
    where p.id = any(coalesce(p_participants, '{}'::uuid[]))
      and p.id is distinct from original.created_by
      and not exists (select 1 from public.visit_participants vp where vp.visit_id = p_visit_id and vp.publisher_id = p.id);
end $$;
revoke all on function public.edit_visit_record(uuid,date,text,text,text,uuid[]) from public;
grant execute on function public.edit_visit_record(uuid,date,text,text,text,uuid[]) to authenticated;
notify pgrst, 'reload schema';
