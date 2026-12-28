-- Allow the requesting elder to approve new non-elder accounts.
create or replace function public.claim_sensitive_change(p_id uuid, p_decision text)
returns public.sensitive_change_requests language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.sensitive_change_requests;
begin
  if not public.is_admin() or not public.is_active_publisher() then raise exception 'Active elder required'; end if;
  if p_decision not in ('approve','reject') then raise exception 'Invalid decision'; end if;
  select * into r from public.sensitive_change_requests where id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'Request is no longer pending'; end if;
  if r.requested_by = auth.uid() and not (
    r.action = 'publisher.create' and coalesce(r.payload->>'role', 'publisher') in ('publisher','ministerial_servant','circuit_overseer')
  ) then raise exception 'Another elder must review this request'; end if;
  if p_decision = 'approve' and not exists (select 1 from public.profiles where id = r.requested_by and role = 'admin' and is_active) then
    raise exception 'The requester is no longer an active elder';
  end if;
  update public.sensitive_change_requests set status = case when p_decision = 'approve' then 'processing' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = p_id returning * into r;
  return r;
end $$;


revoke all on function public.claim_sensitive_change(uuid,text) from public;
grant execute on function public.claim_sensitive_change(uuid,text) to authenticated;
notify pgrst, 'reload schema';
