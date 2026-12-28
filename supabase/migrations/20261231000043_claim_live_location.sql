-- An explicit Share action may replace the same user's older sharing session.
create or replace function public.claim_live_location(p_session uuid, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_active_publisher() or p_session is null
    or p_lat is null or p_lng is null
    or not (p_lat between -90 and 90 and p_lng between -180 and 180) then
    raise exception 'Active account and valid coordinates required' using errcode = '42501';
  end if;
  delete from public.live_locations where user_id = auth.uid();
  perform public.share_live_location(p_session, p_lat, p_lng);
end $$;
revoke all on function public.claim_live_location(uuid, double precision, double precision) from public, anon;
grant execute on function public.claim_live_location(uuid, double precision, double precision) to authenticated;
notify pgrst, 'reload schema';
