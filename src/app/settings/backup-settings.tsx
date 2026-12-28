"use client";

import { useImperativeHandle, useState, type Ref } from "react";
import { strToU8, zipSync } from "fflate";
import { backupSections } from "@/lib/backup-tables";

const MAX_BYTES = 150 * 1024 * 1024;
async function request(params: Record<string, string>) {
  const response = await fetch(`/api/backup?${new URLSearchParams(params)}`, { cache: "no-store" });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error ?? `Backup request failed (${response.status}).`);
  }
  return response.json();
}

export type BackupHandle = { safetyBackup: (passphrase: string) => Promise<boolean> };
export default function BackupSettings({ ref }: { ref?: Ref<BackupHandle> }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [progress, setProgress] = useState("");
  const [completed, setCompleted] = useState(0);
  const [totalSteps, setTotalSteps] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>(() => backupSections.map(section => section.id));

  function toggleSection(id: string) {
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  async function download(safetyPassphrase?: string) {
    setError("");
    const passphrase = safetyPassphrase ?? password;
    if (busy || passphrase.length < 12 || (!safetyPassphrase && password !== confirm)) {
      setError("Enter matching passphrases of at least 12 characters."); return false;
    }
    if (!safetyPassphrase && !selected.length) { setError("Select at least one backup section."); return false; }
    const sections = backupSections.filter(section => safetyPassphrase || selected.includes(section.id));
    const buckets = sections.flatMap<string>(section => [...section.buckets]);
    const tables = sections.flatMap<string>(section => [...section.tables]);
    if (sections.some(section => "auth" in section && section.auth)) tables.push("auth_users");
    setBusy(true);
    setCompleted(0); setTotalSteps(0);
    try {
      const files: Record<string, Uint8Array> = {};
      let total = 0;
      function add(name: string, bytes: Uint8Array) {
        total += bytes.byteLength;
        if (total > MAX_BYTES) throw new Error("Backup exceeds the 150 MB browser limit. Use a database and storage export instead.");
        if (name.split("/").some(part => part === ".." || part === "." || !part)) throw new Error("Invalid backup file path.");
        files[name] = bytes;
      }
      const counts: Record<string, number> = {};
      const photos: { bucket: string; path: string }[] = [];
      for (const bucket of buckets) {
        let cursor: string | null = null;
        do {
          setProgress(`Finding photos · ${photos.length} found`);
          const result = await request({ kind: "list-flat", bucket, ...(cursor ? { cursor } : {}) });
          for (const path of result.paths as string[]) photos.push({ bucket, path });
          cursor = result.nextCursor;
        } while (cursor);
      }
      setTotalSteps(tables.length + photos.length + 1);
      let done = 0;
      for (const table of tables) {
        setProgress(`Exporting ${table}…`);
        const rows: unknown[] = [];
        let rowBytes = 0;
        for (let page = 0; ; page++) {
          const result = await request({ kind: table === "auth_users" ? "users" : "table", name: table, page: String(page) });
          rows.push(...result.rows);
          rowBytes += strToU8(JSON.stringify(result.rows)).byteLength;
          setProgress(`Exporting ${table} · ${rows.length} records`);
          if (rowBytes + total > MAX_BYTES) throw new Error("Backup exceeds the 150 MB browser limit.");
          if (!result.more) break;
        }
        counts[table] = rows.length;
        add(`database/${table}.json`, strToU8(JSON.stringify(rows, null, 2)));
        setCompleted(++done);
      }
      for (let index = 0; index < photos.length;) {
        setProgress(`Downloading photos · ${done - tables.length} of ${photos.length} completed`);
        const bucket = photos[index].bucket;
        const paths: string[] = [];
        while (index < photos.length && photos[index].bucket === bucket && paths.length < 50) paths.push(photos[index++].path);
        const signed = await fetch("/api/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bucket, paths }) });
        if (!signed.ok) throw new Error("Could not prepare photo downloads.");
        const { urls } = await signed.json() as { urls: string[] };
        for (let offset = 0; offset < paths.length; offset += 8) {
          const batch = await Promise.all(paths.slice(offset, offset + 8).map(async (path, position) => {
            const response = await fetch(urls[offset + position], { cache: "no-store" });
            if (!response.ok) throw new Error("A photo could not be downloaded. Backup was stopped.");
            return { path, bytes: new Uint8Array(await response.arrayBuffer()) };
          }));
          for (const { path, bytes } of batch) {
            add(`storage/${bucket}/${path}`, bytes);
            setCompleted(++done);
          }
        }
      }
      const date = new Date().toISOString();
      add("manifest.json", strToU8(JSON.stringify({ format: 1, createdAt: date, sections: sections.map(section => section.id), tables: counts, buckets }, null, 2)));
      add("RECOVERY.txt", strToU8("JW Ministry Tracker application backup\n\nDecrypt the .mtrbackup file with backup-decrypt.mjs and your passphrase. The resulting ZIP contains database JSON and storage objects. This is an application export, not a full Supabase database dump. Auth passwords and sessions are excluded. Restore accounts and IDs carefully using Supabase administration; restore rows in dependency order and upload photos to their original bucket paths. Keep the original PIN encryption key separately. Test recovery in a staging project.\n"));
      setProgress("Encrypting backup…");
      await new Promise(resolve => setTimeout(resolve, 30));
      const zip = zipSync(files, { level: 1 });
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
      const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new Uint8Array(zip));
      const blob = new Blob(["MTRBK001", salt, iv, encrypted], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a"); link.href = url; link.download = `ministry-${safetyPassphrase ? "safety-" : ""}backup-${date.slice(0, 10)}.mtrbackup`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setCompleted(++done); setPassword(""); setConfirm(""); setProgress("Backup downloaded.");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Backup failed."); setProgress("");
      return false;
    } finally { setBusy(false); }
  }

  useImperativeHandle(ref, () => ({ safetyBackup: passphrase => download(passphrase) }));

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <h2 className="font-semibold">Data Backup</h2>
    <p className="mt-1 text-sm text-slate-500">Choose which records and photos to include in your encrypted backup. Keep the passphrase and your PIN encryption key safe. Auth passwords are excluded.</p>
    <form className="mt-4 space-y-3" onSubmit={event => { event.preventDefault(); void download(); }}>
      <fieldset disabled={busy} className="space-y-2">
        <legend className="font-semibold">What to Back Up</legend>
        <div className="flex gap-3 text-sm">
          <button type="button" className="underline" onClick={() => setSelected(backupSections.map(section => section.id))}>Select All</button>
          <button type="button" className="underline" onClick={() => setSelected([])}>Clear All</button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {backupSections.map(section => <label key={section.id} className="flex items-center gap-2 rounded-lg border border-slate-300 p-2 text-sm dark:border-slate-700">
            <input type="checkbox" className="accent-accent" checked={selected.includes(section.id)} onChange={() => toggleSection(section.id)} />
            {section.label}
          </label>)}
        </div>
        <p className="text-xs text-slate-500">A partial backup may need related sections for recovery. Select All for the most complete application backup. Private notes are included only when selected.</p>
      </fieldset>
      <label className="block text-sm">Backup Passphrase<input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} className="mt-1 block w-full rounded-lg border border-slate-400 bg-transparent p-2" /></label>
      <label className="block text-sm">Confirm Passphrase<input type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} disabled={busy} className="mt-1 block w-full rounded-lg border border-slate-400 bg-transparent p-2" /></label>
      <button disabled={busy || !selected.length} className="rounded-xl bg-accent px-4 py-2 font-semibold text-white disabled:opacity-60">{busy ? "Preparing Backup…" : "Download Encrypted Backup"}</button>
      {(busy || totalSteps > 0 && completed === totalSteps) && <div className="space-y-1">
        {totalSteps > 0 ? <>
          <div className="flex justify-between text-xs text-slate-500"><span>{completed} of {totalSteps} items</span><span>{Math.floor(completed / totalSteps * 100)}%</span></div>
          <progress aria-label="Backup progress" className="h-2 w-full accent-accent" max={totalSteps} value={completed} />
        </> : <progress aria-label="Finding backup items" className="h-2 w-full accent-accent" />}
      </div>}
      <p role="status" className="text-sm">{progress}</p>{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
    <a className="mt-3 inline-block text-sm underline" href="/backup-decrypt.mjs" download>Download Recovery Tool</a>
  </section>;
}
