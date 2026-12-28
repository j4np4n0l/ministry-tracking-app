"use client";

import { useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";

const button = "rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700 disabled:opacity-50";
type Preview = { eligible: number; skipped: number; invalid: number; issues: string[] };

export default function ImportVisits() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function send(apply: boolean) {
    if (!file) return;
    setConfirm(false); setBusy(true); setError(""); setMessage("");
    const form = new FormData(); form.set("file", file); form.set("action", apply ? "apply" : "preview");
    try {
      const response = await fetch("/api/data-migration/visits", { method: "POST", body: form });
      const result = await response.json() as Preview & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Visit import failed.");
      if (apply) {
        setMessage(`${result.eligible} Visits imported · ${result.skipped} duplicates skipped.`);
        setPreview(null); setFile(null);
      } else setPreview(result);
    } catch (e) { setError(e instanceof Error ? e.message : "Visit import failed."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <h2 className="font-semibold">Import Visits</h2>
    <p className="text-sm text-slate-500">Use the Visits template or export. Person IDs must match existing People and publisher names must match active accounts.</p>
    <input key={message ? "done" : "select"} type="file" accept=".xlsx" disabled={busy} className="block w-full text-sm"
      onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setMessage(""); setError(""); }} />
    <div className="flex flex-wrap gap-2">
      <button disabled={!file || busy} onClick={() => void send(false)} className={button}>Preview Visits</button>
      {preview && <button disabled={busy || !!preview.invalid || !preview.eligible} onClick={() => setConfirm(true)} className={button}>Import Visits</button>}
    </div>
    {preview && <div className="text-sm">
      <p>{preview.eligible} Ready · {preview.skipped} Duplicates · {preview.invalid} Invalid</p>
      {!!preview.issues.length && <ul className="mt-2 list-disc pl-5 text-red-600">{preview.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>}
    </div>}
    {message && <p role="status" className="text-sm text-emerald-600">{message}</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {confirm && <ConfirmDialog title="Import Visits?" description="Add the previewed Visits. Existing duplicate records will be skipped."
      confirmLabel="Import Visits" onCancel={() => setConfirm(false)} onConfirm={() => void send(true)} />}
  </section>;
}
