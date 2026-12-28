# Ministry Tracker

A Next.js and Supabase workspace for managing People, visits, territories, groups, and publishers.

## Deployment Model

Each congregation runs its own hosting deployment and Supabase project. Keep the database, authentication users, storage, and environment secrets separate for each installation.

## Local Development

1. Install Node.js and run `npm ci`.
2. Copy `.env.example` to `.env.local` and fill in your own Supabase project values.
3. Configure the database and first elder using the [installation guide](docs/installation.md).
4. Run `npm run dev` and open http://localhost:3000.

Generate a unique PIN encryption key with:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep the key and Supabase server secret private. Back up the encryption key securely because saved PINs depend on it.

## Notification Storage

Notifications use private app files in `.app-data/notifications` by default.
Set `APP_NOTIFICATION_STORAGE_DIR` to a private, writable, persistent directory in production.
Run one app instance with this file store. Ephemeral hosting and multiple independent
instances cannot reliably share these files. Use a hosting plan with a persistent
volume or implement a shared storage adapter before deploying there.

Read notifications are removed after three days. Cleanup runs hourly while the
app is running and on subsequent requests. Notifications are refreshed every minute
from recent application records, using the signed-in user's permissions. Apply
the latest SQL migration to stop the old database notification writes. Existing
database notification rows are retained for historical review and are not displayed
by the new notification bell.

## Checks

```sh
npm run lint
npm run build
```

## Sharing the Template

This repository is the source of the official Ministry Tracker application.
Use `develop` for changes and promote reviewed, tested releases to `main`.
Each congregation installs the source with its own Supabase project, hosting,
environment keys, and installation owner. No congregation data is distributed.

For an empty Supabase project, follow [the installation guide](docs/installation.md).
Existing installations should keep their databases and apply only outstanding
migrations. Never run `supabase/000_initial_schema.sql` on an existing installation.

To create a source-only archive, run `npm run release:official`. The archive
excludes Git history, local environment files, and app storage.

Before changing repository visibility or enabling GitHub template sharing,
review the full Git history for private information and rotate any exposed
credentials. Current-file cleanup does not remove historical copies.
