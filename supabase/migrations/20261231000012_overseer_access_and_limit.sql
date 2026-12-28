-- Allow authenticated People reads and inserts through the existing RLS policies.
grant select, insert on table public.contacts to authenticated;

-- Serialize role changes so simultaneous requests cannot exceed the limit.
create or replace function public.limit_circuit_overseer_accounts()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.role = 'circuit_overseer' then
    if tg_op = 'UPDATE' and old.role = 'circuit_overseer' then return new; end if;
    perform pg_advisory_xact_lock(728104219);
    if (select count(*) from public.profiles where role = 'circuit_overseer' and id <> new.id) >= 2 then
      raise exception 'Only two Circuit Overseer accounts are allowed.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists limit_circuit_overseer_accounts on public.profiles;
create trigger limit_circuit_overseer_accounts before insert or update of role on public.profiles
for each row execute function public.limit_circuit_overseer_accounts();
notify pgrst, 'reload schema';
