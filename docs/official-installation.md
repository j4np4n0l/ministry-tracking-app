# Install JW Ministry Tracker for Your Congregation

Each congregation needs its own Supabase project and hosting account. These steps start with an empty database. Never use the fresh-install SQL on an existing installation.

## 1. Prepare

Install Node.js 20 or newer, download the source, and open a terminal in the project folder. Run:

```sh
npm ci
npm run setup
```

This creates `.env.local` and generates a unique PIN encryption key. It leaves an existing file unchanged. Open `.env.local` and enter your own Supabase project URL, publishable key and server secret from the Supabase dashboard. Keep the server secret and encryption key private. Do not upload this file to GitHub.

```sh
npm run setup:check
```

This checks the format of your local settings. It does not verify the connection.

## 2. Create the database

Create a new, empty Supabase project. Run:

```sh
npm run setup:sql
```

Open `supabase/fresh-install.generated.sql`, copy its contents into the Supabase SQL Editor, and run it once. The file combines the empty schema and ordered migrations. This combined installation has not yet been verified against a fresh hosted Supabase project. If SQL reports an error, stop and review it before continuing. The generated file is local and ignored by Git.

## 3. Set up the first elder

In Supabase Authentication, create a user with an email and a password of at least 8 characters. If a longer minimum is enforced, review the Supabase Auth password policy. Copy the user ID. Create the matching active `public.profiles` row with the same ID, separate first and last names, and role `admin`. Then run the following SQL with that ID in place of the placeholder.

```sql
insert into public.installation_owner (singleton, user_id)
select true, id from public.profiles
where id = '00000000-0000-0000-0000-000000000000'::uuid
  and role = 'admin' and is_active
on conflict (singleton) do update set user_id = excluded.user_id;
```

## 4. Start and customize

```sh
npm run dev
```

Open http://localhost:3000 and sign in with the elder account. Set the congregation name and photo in Settings. Add cities in Supabase as needed:

```sql
insert into public.cities (name) values ('Your city') on conflict (name) do nothing;
```

## 5. Deploy

Run `npm run build` and configure your hosting service with the same environment variables. Use a private persistent directory for notifications, as described in the README. Back up the encryption key securely. Test sign-in, permissions, uploads and imports before inviting users.

For Vercel, create and connect a **private** Blob store under the project's Storage tab. Confirm `BLOB_READ_WRITE_TOKEN` is available to the Production environment. Set a unique server-only `CRON_SECRET` for the daily notification cleanup job. The app automatically uses private Blob storage on Vercel. Redeploy after changing environment settings and check the cron logs. Do not use a public Blob store for notifications.

To preserve local notification read states, add the private store token to your local `.env.local` and run `npm run notifications:transfer`. This copies local notification files to the configured store and leaves the originals intact.

For an existing installation, apply only outstanding migrations in filename order. Never run the fresh-install SQL there.
