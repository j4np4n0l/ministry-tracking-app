# Official Source Release

This archive contains application source and an empty database schema. It contains no congregation records, account credentials, uploaded photos, notification files, or Git history.

## Prepare a new installation

1. Create a separate Supabase project and hosting project. Never connect a new congregation to an existing congregation's database.
2. Run `npm ci`. Copy `.env.example` to `.env.local` and enter the new project's URL, publishable key, and server secret. Generate a unique encryption key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep the server secret and encryption key private.
3. On an empty Supabase project, run `supabase/000_initial_schema.sql` in SQL Editor, then run the files in `supabase/migrations` in filename order. This baseline is derived from the project's historical clean schema and still requires verification on a fresh staging project. Stop if any SQL fails. Do not run the baseline against an existing installation.
4. Create the first elder through Supabase Auth and create the matching active `public.profiles` row using the same Auth user ID. Set the profile's first and last names and role `admin`. Configure the installation owner with the SQL below, replacing the UUID.
5. Start the app with `npm run dev`, sign in using the configured Auth account, and set the congregation name and logo in Settings.

```sql
insert into public.installation_owner (singleton, user_id)
select true, id from public.profiles
where id = '00000000-0000-0000-0000-000000000000'::uuid
  and role = 'admin' and is_active
on conflict (singleton) do update set user_id = excluded.user_id;
```

Add city names for territory filtering as needed using the SQL Editor:

```sql
insert into public.cities (name) values ('Your city') on conflict (name) do nothing;
```

## Before production

Verify sign-in, owner permissions, row-level security, uploads, imports, and backups on staging. Configure a private persistent notification volume as described in the README. Use a separate secret and encryption key for every installation. Do not copy data, storage objects, or environment files from another congregation.

## Build another source archive

Run `node scripts/create-official-release.mjs`. The archive is written to `releases/ministry-tracker-source.zip`. Review it before sharing.
