# JW Field Ministry

JW Field Ministry is a self-hosted workspace for organizing the field ministry of Jehovah’s Witnesses. It helps congregations coordinate return visits, Bible studies, publishers, groups and preaching territories.

This is an independently developed tool. Each congregation manages its own installation, access and data.

## Features

Publishers can open **User Guide** from the app menu for step-by-step instructions. See the [publisher quick start](docs/publisher-guide.md).

- **People and visits** — manage records, visit history, follow-ups, partners and map locations.
- **Territories** — manage boundaries, import KML/KMZ files, assign groups and record work.
- **Publishers and groups** — manage accounts, roles, group assignments and permissions.
- **Reports and planning** — review ministry activity, personal notes and reminders.
- **Approvals and activity** — review sensitive requests and maintain limited activity and technical audit histories.
- **Data tools** — import and export spreadsheet templates, match photos, and download encrypted selective backups with a guided restore workflow.
- **Settings** — customize the congregation name, photo, appearance and personal preferences.

## Get started

Each congregation needs its own Supabase project and hosting deployment. Never share environment secrets or connect a new congregation to another congregation’s database.

1. Select **Use this template** on GitHub and open your new repository locally.
2. Install Node.js 20 or newer, then run `npm ci` and `npm run setup`.
3. Enter your own Supabase settings in `.env.local`, then run `npm run setup:check`.
4. Follow the [installation guide](docs/installation.md) to create the database and first elder account.
5. Run `npm run dev` and open `http://localhost:3000`.

For an existing installation, apply only outstanding migrations. Never run the fresh-install schema against an existing database.

## Backups and privacy

The installation owner can download an encrypted application backup from **Settings → Data Backup**. Select records and photos as needed. Guided restoration previews existing IDs, creates a safety backup and asks for confirmation. Account credentials and permissions require separate recovery. See the [offline backup guide](docs/offline-backup.md) for limitations and recovery steps.

Keep the PIN encryption key, backup passphrases and server secrets in secure storage. Restrict access to congregation data and keep a separate recovery copy.

## Hosting and checks

```sh
npm run lint
npm run build
```

Notifications use a private local directory during development. On Vercel, connect a **private Vercel Blob store** and configure `BLOB_READ_WRITE_TOKEN` and a unique `CRON_SECRET`. The app uses Blob automatically on Vercel and schedules daily cleanup. No notification database table is required. Other hosts can set `APP_NOTIFICATION_STORAGE_DIR` to a private persistent directory. See the installation guide for production checks.

To copy existing local notification read states to your private Blob store, set its token in `.env.local` and run `npm run notifications:transfer` locally. This uploads notification files to the configured store and leaves the originals unchanged.

To package source without local environment files or app storage, run `npm run release:official`.
