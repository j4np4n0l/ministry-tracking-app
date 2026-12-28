# Offline Application Backup

Sign in as the installation owner and open Settings → Data Backup. Enter and confirm a unique passphrase of at least 12 characters, then download the encrypted `.mtrbackup` file. Keep the passphrase in a password manager and store a second copy of the file on an encrypted external drive. The passphrase cannot be recovered by the app.

The archive includes application table data, private notes, account identifiers and basic account details, and objects from the three application photo buckets. It excludes Auth passwords, sessions, external notification files, Supabase project configuration and environment secrets. Store the original `PUBLISHER_PIN_ENCRYPTION_KEY` separately in a secure location. This is an application export, not a transaction-consistent PostgreSQL dump. Avoid changes while exporting. The browser limit is 150 MB of uncompressed data.

## Read the backup

Download the recovery tool from Settings. Install Node.js and place `backup-decrypt.mjs` alongside the backup. In a terminal in that folder run

```sh
node backup-decrypt.mjs ministry-backup-YYYY-MM-DD.mtrbackup
```

Enter the passphrase when prompted. The tool writes a decrypted ZIP beside the backup and refuses to overwrite an existing ZIP. Extract it in a private location and remove the decrypted copy when finished. The ZIP contains a manifest, JSON tables, photos at their original bucket paths and recovery notes.

## Recovery

Use a separate staging Supabase project for a recovery rehearsal. Set up the matching schema and migrations. Recreate Auth accounts with matching IDs where supported, or map old IDs to new IDs consistently before restoring related records. Reset account credentials. Restore application tables in foreign-key dependency order, upload photos to their original bucket paths, and configure the original PIN encryption key securely. Verify permissions and record counts before using the recovered project. Keep a separate database dump and storage backup for disaster recovery when possible.
