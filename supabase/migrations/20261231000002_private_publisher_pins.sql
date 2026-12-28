-- Keep encrypted PINs accessible only through the server's service role.
-- Preserve existing table-level privileges on the other profile columns.
do $$
declare
  grantee_name text;
  privilege_name text;
  allowed_columns text;
  had_table_privilege boolean;
begin
  select string_agg(quote_ident(attname), ', ' order by attnum)
    into allowed_columns
    from pg_attribute
   where attrelid = 'public.profiles'::regclass
     and attnum > 0 and not attisdropped and attname <> 'pin_encrypted';

  foreach grantee_name in array array['anon', 'authenticated'] loop
    foreach privilege_name in array array['SELECT', 'UPDATE', 'INSERT'] loop
      had_table_privilege := has_table_privilege(grantee_name, 'public.profiles', privilege_name);
      execute format('revoke %s on table public.profiles from %I', privilege_name, grantee_name);
      execute format('revoke %s (pin_encrypted) on table public.profiles from %I', privilege_name, grantee_name);
      if had_table_privilege then
        execute format('grant %s (%s) on table public.profiles to %I', privilege_name, allowed_columns, grantee_name);
      end if;
    end loop;
  end loop;
end $$;

notify pgrst, 'reload schema';
