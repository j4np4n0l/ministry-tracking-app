"use client";

import { useState } from "react";
import { unzipSync, strFromU8 } from "fflate";
import { createClient } from "@/lib/supabase/client";
import { restoreTables, isRestoreTable, isRestoreBucket } from "@/lib/restore-tables";

type Row = { id: string; [key: string]: unknown };
type Item = { key: string; label: string; rows?: Row[]; bucket?: string; photos?: { path: string; bytes: Uint8Array }[]; existing: Set<string> };
type Result = { written: number; skipped: number; failed: number };
const MAX = 150 * 1024 * 1024;

async function api(body: object) {
  const response = await fetch("/api/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "Restore request failed.");
  return data;
}

async function decrypt(file: File, passphrase: string) {
  if (file.size > MAX + 5 * 1024 * 1024) throw new Error("Backup exceeds the browser size limit.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 52 || strFromU8(bytes.slice(0, 8)) !== "MTRBK001") throw new Error("Invalid JW Ministry Tracker backup.");
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: bytes.slice(8, 24), iterations: 310000, hash: "SHA-256" }, material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  let zip: ArrayBuffer;
  try { zip = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(24, 36) }, key, bytes.slice(36)); }
  catch { throw new Error("Incorrect passphrase or damaged backup."); }
  let size = 0;
  return unzipSync(new Uint8Array(zip), { filter: entry => {
    size += entry.originalSize;
    if (size > MAX) throw new Error("Unpacked backup exceeds the 150 MB browser limit.");
    return !entry.name.endsWith("/");
  } });
}

export default function RestoreSettings({ safetyBackup }: { safetyBackup: (passphrase: string) => Promise<boolean> }) {
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [unsupported, setUnsupported] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<"skip" | "update">("skip");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [safetyPass, setSafetyPass] = useState("");
  const [safetyConfirm, setSafetyConfirm] = useState("");
  const [safetyReady, setSafetyReady] = useState(false);
  const [report, setReport] = useState<Record<string, Result> | null>(null);
  const [restoreProgress, setRestoreProgress] = useState<{ done: number; total: number } | null>(null);

  async function preview() {
    if (!file || !passphrase) { setError("Choose a backup and enter its passphrase."); return; }
    setBusy(true); setError(""); setItems([]); setReport(null); setStatus("Decrypting backup…");
    try {
      const files = await decrypt(file, passphrase);
      if (!files["manifest.json"]) throw new Error("Backup manifest is missing.");
      const found: Item[] = [];
      const ignored: string[] = [];
      for (const [name, bytes] of Object.entries(files)) {
        const match = /^database\/([a-z_]+)\.json$/.exec(name);
        if (match && !isRestoreTable(match[1])) ignored.push(match[1]);
        if (!match && !name.startsWith("storage/")) continue;
        if (!match) {
          const photo = /^storage\/([^/]+)\/(.+)$/.exec(name);
          if (!photo || !isRestoreBucket(photo[1]) || photo[2].includes("..") || /[\\\u0000]/.test(photo[2])) continue;
          let item = found.find(entry => entry.bucket === photo[1]);
          if (!item) { item = { key: photo[1], label: photo[1], bucket: photo[1], photos: [], existing: new Set() }; found.push(item); }
          item.photos!.push({ path: photo[2], bytes });
        }
      }
      for (const table of restoreTables) {
        const bytes = files[`database/${table}.json`];
        if (!bytes) continue;
        const rows = JSON.parse(strFromU8(bytes)) as Row[];
        if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== "string")) throw new Error(`Invalid records in ${table}.`);
        const existing = new Set<string>();
        for (let i = 0; i < rows.length; i += 50) {
          setStatus(`Checking ${table} · ${i} of ${rows.length}`);
          const result = await api({ action: "preview", table, ids: rows.slice(i, i + 50).map(row => row.id) });
          for (const id of result.existing) existing.add(id);
        }
        found.push({ key: table, label: table.replaceAll("_", " "), rows, existing });
      }
      for (const item of found.filter(entry => entry.bucket)) {
        let cursor: string | null = null;
        const paths = new Set<string>();
        do {
          setStatus(`Checking ${item.bucket}…`);
          const params: URLSearchParams = new URLSearchParams({ kind: "list-flat", bucket: item.bucket!, ...(cursor ? { cursor } : {}) });
          const response: Response = await fetch(`/api/backup?${params}`, { cache: "no-store" });
          if (!response.ok) throw new Error("Could not check existing photos.");
          const result: { paths: string[]; nextCursor: string | null } = await response.json();
          for (const path of result.paths as string[]) paths.add(path);
          cursor = result.nextCursor;
        } while (cursor);
        item.existing = new Set(item.photos!.filter(photo => paths.has(photo.path)).map(photo => photo.path));
      }
      if (!found.length) throw new Error("This backup has no automatically restorable sections.");
      setItems(found); setSelected(found.map(item => item.key)); setUnsupported(ignored); setPassphrase(""); setStatus("Preview ready. No changes have been made.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Preview failed."); setStatus(""); }
    finally { setBusy(false); }
  }

  async function prepareSafety() {
    if (safetyPass.length < 12 || safetyPass !== safetyConfirm) { setError("Enter matching safety passphrases of at least 12 characters."); return; }
    setBusy(true); setError(""); setStatus("Creating full safety backup…");
    const ok = await safetyBackup(safetyPass);
    setBusy(false);
    if (!ok) { setError("Safety backup failed. Restore has not started."); setStatus(""); return; }
    setSafetyPass(""); setSafetyConfirm(""); setSafetyReady(true); setStatus("Safety backup prepared.");
  }

  async function restore() {
    if (!safetyReady) return;
    setBusy(true); setError(""); setConfirmOpen(false); setRestoreProgress(null);
    const results: Record<string, Result> = {};
    try {
      const client = createClient();
      const ordered = [...items].filter(item => selected.includes(item.key)).sort((a, b) => {
        const rank = (item: Item) => item.bucket ? restoreTables.length : restoreTables.indexOf(item.key as typeof restoreTables[number]);
        return rank(a) - rank(b);
      });
      const total = ordered.reduce((sum, item) => sum + (item.rows?.length ?? item.photos?.length ?? 0), 0);
      let done = 0;
      setRestoreProgress({ done, total });
      for (const item of ordered) {
        const result = { written: 0, skipped: 0, failed: 0 }; results[item.key] = result;
        if (item.rows) {
          for (let i = 0; i < item.rows.length; i += 20) {
            const batch = item.rows.slice(i, i + 20);
            const rows = mode === "skip" ? batch.filter(row => !item.existing.has(row.id)) : batch;
            result.skipped += batch.length - rows.length;
            if (rows.length) {
              try {
                const response = await api({ action: "write", table: item.key, mode, rows });
                result.written += response.written; result.skipped += response.skipped;
              } catch {
                // Isolate invalid references so one bad row does not discard the entire batch.
                for (const row of rows) {
                  try {
                    const response = await api({ action: "write", table: item.key, mode, rows: [row] });
                    result.written += response.written; result.skipped += response.skipped;
                  } catch { result.failed++; }
                }
              }
            }
            done += batch.length; setRestoreProgress({ done, total }); setStatus(`Restoring ${item.label} · ${done} of ${total}`);
          }
        } else if (item.bucket) {
          for (const photo of item.photos ?? []) {
            if (item.existing.has(photo.path)) result.skipped++;
            else {
              try {
                const { token } = await api({ action: "photo", bucket: item.bucket, path: photo.path });
                const type = /\.png$/i.test(photo.path) ? "image/png" : /\.jpe?g$/i.test(photo.path) ? "image/jpeg" : "image/webp";
                const { error: uploadError } = await client.storage.from(item.bucket).uploadToSignedUrl(photo.path, token, new Blob([new Uint8Array(photo.bytes)], { type }), { contentType: type });
                if (uploadError) result.failed++; else result.written++;
              } catch { result.failed++; }
            }
            setRestoreProgress({ done: ++done, total }); setStatus(`Restoring ${item.label} · ${done} of ${total}`);
          }
        }
      }
      setStatus("Restore finished. Review the report below.");
    } catch { setError("Restore interrupted. Review the report before retrying."); setStatus(""); }
    finally { setReport(results); setBusy(false); setSafetyReady(false); }
  }

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <h2 className="font-semibold">Restore Backup</h2>
    <p className="mt-1 text-sm text-slate-500">Preview an encrypted backup locally, then restore selected records and photos. Existing records are matched by ID. Accounts, permissions and other unsupported sections require manual recovery.</p>
    <div className="mt-4 space-y-3">
      <label className="block text-sm">Backup File<input type="file" accept=".mtrbackup" disabled={busy} onChange={e => { setFile(e.target.files?.[0] ?? null); setItems([]); setReport(null); setStatus(""); }} className="mt-1 block w-full" /></label>
      <label className="block text-sm">Backup Passphrase<input type="password" autoComplete="off" value={passphrase} onChange={e => setPassphrase(e.target.value)} disabled={busy} className="mt-1 block w-full rounded-lg border border-slate-400 bg-transparent p-2" /></label>
      <button disabled={busy || !file || !passphrase} onClick={() => void preview()} className="rounded-xl bg-accent px-4 py-2 text-white disabled:opacity-60">Preview Backup</button>
      {!!items.length && <div className="space-y-3">
        <fieldset disabled={busy} className="space-y-2"><legend className="font-semibold">Select Sections</legend>
          {items.map(item => <label key={item.key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(item.key)} onChange={() => setSelected(current => current.includes(item.key) ? current.filter(key => key !== item.key) : [...current, item.key])} />
            <span className="capitalize">{item.label}</span> · {item.rows?.length ?? item.photos?.length} items · {item.existing.size} already present</label>)}
        </fieldset>
        {!!unsupported.length && <p className="text-sm text-amber-600">Manual recovery required for {unsupported.join(", ")}.</p>}
        <label className="block text-sm">Existing Records<select value={mode} disabled={busy} onChange={e => setMode(e.target.value as "skip" | "update")} className="mt-1 block rounded-lg border border-slate-400 bg-transparent p-2"><option value="skip">Skip Existing (Recommended)</option><option value="update">Update Existing Records</option></select></label>
        <p className="text-xs text-slate-500">Photos already present are always skipped. Updates can overwrite current records. Missing related accounts may prevent some records from restoring.</p>
        <button disabled={busy || !selected.length} onClick={() => { setConfirmOpen(true); setSafetyReady(false); setError(""); }} className="rounded-xl bg-accent px-4 py-2 text-white disabled:opacity-60">Restore Selected</button>
      </div>}
      <p role="status" className="text-sm">{status}</p>{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {restoreProgress && restoreProgress.total > 0 && <div><progress aria-label="Restore progress" className="h-2 w-full accent-accent" value={restoreProgress.done} max={restoreProgress.total} /><p className="text-xs">{Math.floor(restoreProgress.done / restoreProgress.total * 100)}%</p></div>}
      {report && <div className="rounded-lg border border-slate-400 p-3"><h3 className="font-semibold">Recovery Report</h3>{Object.entries(report).map(([key, value]) => <p key={key} className="text-sm">{key} · {value.written} restored · {value.skipped} skipped · {value.failed} failed</p>)}</div>}
    </div>
    {confirmOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"><div role="dialog" aria-modal="true" aria-labelledby="restore-confirm-title" className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 dark:bg-slate-900">
      <h3 id="restore-confirm-title" className="font-semibold">Confirm Restore</h3>
      {!safetyReady ? <><p className="text-sm">First download a full safety backup of the current data. Choose a passphrase and save it securely.</p>
        <label className="block text-sm">Safety Passphrase<input type="password" value={safetyPass} onChange={e => setSafetyPass(e.target.value)} disabled={busy} className="mt-1 block w-full rounded-lg border border-slate-400 bg-transparent p-2" /></label>
        <label className="block text-sm">Confirm Safety Passphrase<input type="password" value={safetyConfirm} onChange={e => setSafetyConfirm(e.target.value)} disabled={busy} className="mt-1 block w-full rounded-lg border border-slate-400 bg-transparent p-2" /></label>
        <button disabled={busy} onClick={() => void prepareSafety()} className="rounded-xl bg-accent px-4 py-2 text-white">{busy ? "Preparing Backup…" : "Download Safety Backup"}</button></>
        : <><p className="text-sm">Confirm that you saved the safety backup and its passphrase. Restoring will write the selected data.</p><button onClick={() => void restore()} className="rounded-xl bg-accent px-4 py-2 text-white">Confirm and Restore</button></>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} onClick={() => { setConfirmOpen(false); setSafetyPass(""); setSafetyConfirm(""); }} className="ml-3 text-sm underline">Cancel</button>
    </div></div>}
  </section>;
}
