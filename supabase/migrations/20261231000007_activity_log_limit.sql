-- Keep the newest 100 activity entries across the workspace.
create or replace function public.trim_activity_log()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(814503271);
  delete from public.activity_log
  where id in (select id from public.activity_log order by id desc offset 100);
  return new;
end $$;

drop trigger if exists trim_activity_log on public.activity_log;
create trigger trim_activity_log after insert on public.activity_log
for each row execute function public.trim_activity_log();

-- Apply the limit to entries already stored.
delete from public.activity_log
where id in (select id from public.activity_log order by id desc offset 100);

notify pgrst, 'reload schema';
