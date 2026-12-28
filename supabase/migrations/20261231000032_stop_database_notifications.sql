-- Notifications now live in private app storage. Keep the existing table for
-- historical data and remove only notification inserts from application routines.
do $migration$
declare fn record; definition text;
begin
  for fn in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.prosrc ~* $pattern$insert\s+into\s+public\.user_notifications\M$pattern$
  loop
    definition := pg_get_functiondef(fn.oid);
    definition := regexp_replace(definition,
      $pattern$insert\s+into\s+public\.user_notifications\M[^;]*;$pattern$, 'null;', 'gi');
    execute definition;
  end loop;
end $migration$;
notify pgrst, 'reload schema';
