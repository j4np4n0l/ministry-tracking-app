-- Retain only the newest 100 technical audit entries.
begin;
lock table public.audit_logs in share row exclusive mode;

create index if not exists audit_logs_retention_idx
  on public.audit_logs (created_at desc, id desc);

delete from public.audit_logs
where id in (
  select id from public.audit_logs
  order by created_at desc, id desc
  offset 100
);

create or replace function public.trim_technical_audit_logs()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Serialize retention checks for concurrent inserts.
  perform pg_advisory_xact_lock(734901002);
  delete from public.audit_logs
  where id in (
    select id from public.audit_logs
    order by created_at desc, id desc
    offset 100
  );
  return new;
end;
$$;
revoke all on function public.trim_technical_audit_logs() from public, anon, authenticated;
drop trigger if exists limit_technical_audit_logs on public.audit_logs;
create trigger limit_technical_audit_logs
  after insert on public.audit_logs
  for each row execute function public.trim_technical_audit_logs();
commit;
