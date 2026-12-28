import { readdir, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { get, put, BlobPreconditionFailedError } from '@vercel/blob';

if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('Set BLOB_READ_WRITE_TOKEN for a private Blob store in .env.local.');
const root = resolve(process.env.APP_NOTIFICATION_STORAGE_DIR || '.app-data/notifications');
const names = (await readdir(root)).filter(name => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/i.test(name));
let transferred = 0;
for (const name of names) {
  const local = JSON.parse(await readFile(join(root, name), 'utf8'));
  if (!Array.isArray(local.items) || !local.expired || typeof local.expired !== 'object') throw new Error('Invalid local notification file.');
  const pathname = `notifications/${name}`;
  let saved = false;
  for (let attempt = 0; attempt < 6 && !saved; attempt++) {
    const current = await get(pathname, { access: 'private', useCache: false });
    if (current && (current.statusCode !== 200 || !current.blob.etag)) throw new Error('Could not read existing notification state.');
    const remote = current ? await new Response(current.stream).json() : { items: [], expired: {} };
    const items = new Map(local.items.map(item => [item.id, item]));
    for (const item of remote.items) {
      const previous = items.get(item.id);
      items.set(item.id, { ...previous, ...item, read_at: item.read_at || previous?.read_at || null });
    }
    const store = { items: [...items.values()], expired: { ...local.expired, ...remote.expired } };
    try {
      await put(pathname, JSON.stringify(store), { access: 'private', contentType: 'application/json', addRandomSuffix: false,
        ...(current ? { allowOverwrite: true, ifMatch: current.blob.etag } : {}) });
      saved = true;
    } catch (error) {
      if (!(error instanceof BlobPreconditionFailedError) && (current || attempt === 5)) throw error;
    }
  }
  if (!saved) throw new Error('Notification storage remained busy. Retry the transfer.');
  transferred++;
}
console.log(`Transferred ${transferred} notification files. Local files were left unchanged.`);
