-- Elders and Ministerial Servants may delete visits directly.
create or replace function public.require_other_deletion_reviewer()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.status = 'pending' and new.status in ('approved','rejected')
     and old.requested_by = auth.uid()
     and not (old.record_type = 'visit' and (public.is_admin() or public.has_ministry_role('ministerial_servant'))) then
    raise exception 'Another elder must review this deletion request' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.delete_visit_directly(p_visit_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not (public.is_admin() or public.has_ministry_role('ministerial_servant')) then
    raise exception 'Active elder or Ministerial Servant required' using errcode = '42501';
  end if;
  delete from public.visits where id = p_visit_id;
  if not found then raise exception 'Visit no longer exists'; end if;
  update public.deletion_requests set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
    where record_type = 'visit' and record_id = p_visit_id and status = 'pending';
  -- Existing activity triggers record the actor and affected person.
end $$;
revoke all on function public.delete_visit_directly(uuid) from public;
grant execute on function public.delete_visit_directly(uuid) to authenticated;
notify pgrst, 'reload schema';
