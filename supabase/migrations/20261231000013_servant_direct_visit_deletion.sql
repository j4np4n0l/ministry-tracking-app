create or replace function public.require_other_deletion_reviewer()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.status = 'pending' and new.status in ('approved','rejected')
     and old.requested_by = auth.uid()
     and not (old.record_type = 'visit' and public.has_ministry_role('ministerial_servant')) then
    raise exception 'Another elder must review this deletion request' using errcode = '42501';
  end if;
  return new;
end $$;
create or replace function public.review_servant_visit_deletion(request_id uuid, decision text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.deletion_requests;
begin
  if not public.has_ministry_role('ministerial_servant') or decision not in ('approved','rejected') then
    raise exception 'Ministerial Servant and valid decision required' using errcode = '42501';
  end if;
  select * into r from public.deletion_requests where id = request_id and status = 'pending' for update;
  if not found or r.record_type <> 'visit' then
    raise exception 'A pending visit request is required' using errcode = '42501';
  end if;
  if decision = 'approved' then
    delete from public.visits where id = r.record_id;
    if not found then raise exception 'Visit no longer exists'; end if;
  end if;
  update public.deletion_requests set status = decision, reviewed_by = auth.uid(), reviewed_at = now() where id = r.id;
  return jsonb_build_object('decision', decision, 'photo_path', null);
end $$;
revoke all on function public.review_servant_visit_deletion(uuid,text) from public;
grant execute on function public.review_servant_visit_deletion(uuid,text) to authenticated;

create or replace function public.delete_visit_as_servant(p_visit_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.has_ministry_role('ministerial_servant') then
    raise exception 'Ministerial Servant required' using errcode = '42501';
  end if;
  delete from public.visits where id = p_visit_id;
  if not found then raise exception 'Visit no longer exists'; end if;
  update public.deletion_requests set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
    where record_type = 'visit' and record_id = p_visit_id and status = 'pending';
  -- Existing visit and request triggers record the actor and affected person.
end $$;
revoke all on function public.delete_visit_as_servant(uuid) from public;
grant execute on function public.delete_visit_as_servant(uuid) to authenticated;
notify pgrst, 'reload schema';
