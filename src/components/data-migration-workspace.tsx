"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import ConfirmDialog from "@/components/confirm-dialog";
import ImportPublisherRoster from "@/components/import-publisher-roster";
import ImportVisits from "@/components/import-visits";

type Source = "appsheet" | "template";
type Preview = { people: number; visits: number; imageReferences: number; duplicatePeople: number; unresolvedPublishers: number; issues: string[] };
type Batch = { id: string; source: Source; status: "pending" | "approved" | "rejected"; requested_by: string; created_at: string; result: Record<string, number> | null };
const panel = "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900";
const button = "rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700 disabled:opacity-50";
const primary = "rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";

async function compressImage(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1400 / Math.max(bitmap.width,bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1,Math.round(bitmap.width * scale));
    canvas.height = Math.max(1,Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image compression unavailable.");
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve,"image/webp",0.8));
    if (!blob || blob.type !== "image/webp") throw new Error("Image compression failed.");
    return new File([blob],file.name,{ type: "image/webp" });
  } finally { bitmap.close(); }
}

export default function DataMigrationWorkspace({ userId }: { userId: string }) {
  const client = useMemo(() => createClient(), []);
  const source = "template" as const;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reviewPreview, setReviewPreview] = useState<{ id: string; preview: Preview } | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [decision, setDecision] = useState<{ id: string; approve: boolean } | "submit" | null>(null);
  const [photoBatch, setPhotoBatch] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const folder = useRef<HTMLInputElement | null>(null);
  const templateBatches = batches.filter((batch) => batch.source === "template");
  const photoBatches = batches.filter((batch) => batch.status === "approved");

  const load = useCallback(async () => {
    const { data, error: err } = await client.from("data_imports")
      .select("id,source,status,requested_by,created_at,result").order("created_at",{ ascending: false }).limit(100);
    if (err) { setError("Apply the Data Migration SQL query before importing."); return; }
    setBatches((data ?? []) as Batch[]);
  }, [client]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  async function process(action: "preview" | "submit") {
    if (!file) return;
    setDecision(null); setBusy(true); setError(""); setMessage("");
    const form = new FormData(); form.set("file",file); form.set("source",source); form.set("action",action);
    try {
      const response = await fetch("/api/data-migration",{ method: "POST", body: form });
      const result = await response.json() as { preview?: Preview; error?: string };
      if (!response.ok || !result.preview) throw new Error(result.error ?? "Import failed.");
      setPreview(result.preview);
      if (action === "submit") { setMessage("Import applied."); setFile(null); setPreview(null); await load(); }
    } catch (e) { setError(e instanceof Error ? e.message : "Import failed."); if (action === "submit") await load(); }
    finally { setBusy(false); }
  }
  async function review(id: string, approve: boolean) {
    setDecision(null); setBusy(true); setError(""); setMessage("");
    try {
      const { error: err } = await client.rpc("review_data_import",{ p_id: id, p_approve: approve });
      if (err) throw new Error(err.message);
      setReviewPreview(null);
      setMessage(approve ? "Import applied. You can now upload its photos." : "Pending import discarded.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Review failed."); }
    finally { setBusy(false); }
  }
  async function inspect(id: string) {
    setBusy(true); setError(""); setReviewPreview(null);
    try {
      const response = await fetch(`/api/data-migration?id=${id}`,{ cache: "no-store" });
      const result = await response.json() as { preview?: Preview; error?: string };
      if (!response.ok || !result.preview) throw new Error(result.error ?? "Could not load preview.");
      setReviewPreview({ id, preview: result.preview });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load preview."); }
    finally { setBusy(false); }
  }
  async function uploadPhotos() {
    if (!photoBatch || !photos.length) return;
    setBusy(true); setError(""); setMessage(""); setProgress("Checking image matches…");
    try {
      const response = await fetch(`/api/data-migration/photos?import=${photoBatch}`,{ cache: "no-store" });
      const result = await response.json() as { names?: string[]; error?: string };
      if (!response.ok || !result.names) throw new Error(result.error ?? "Could not load matches.");
      const expected = new Set(result.names);
      const counts = new Map<string,number>();
      for (const f of photos) counts.set(f.name.toLowerCase(),(counts.get(f.name.toLowerCase()) ?? 0)+1);
      const matched = photos.filter((f) => expected.has(f.name.toLowerCase()) && counts.get(f.name.toLowerCase()) === 1);
      if (!matched.length) throw new Error("No unique matching image filenames were found.");
      let done = 0, failed = 0, next = 0;
      async function worker() {
        while (next < matched.length) {
          const f = matched[next++], form = new FormData();
          try {
            form.set("file",await compressImage(f)); form.set("import",photoBatch);
            const r = await fetch("/api/data-migration/photos",{ method: "POST", body: form });
            if (!r.ok) failed++;
          } catch { failed++; }
          done++; setProgress(`${done} / ${matched.length} checked`);
        }
      }
      await Promise.all([worker(),worker(),worker()]);
      setMessage(`${done - failed} images processed, ${failed} failed. ${expected.size - matched.length} references remain unmatched in this selection. Existing photos are never overwritten.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Photo upload failed."); }
    finally { setBusy(false); setProgress(""); }
  }
  return <div className="mx-auto max-w-4xl space-y-5">
    <header><h1 className="text-2xl font-bold">Data Migration</h1><p className="mt-1 text-sm text-slate-500">Installation-owner imports, exports, and photo matching.</p></header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{message}</p>}

    <section className={panel}>
      <h2 className="font-semibold">Export And Template</h2>
      <p className="mt-1 text-sm text-slate-500">Exports include active People and their Visits. Publisher names are references to existing accounts. PINs and private notes are excluded.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a className={button} href="/api/data-migration/export?template=1">Download Full Template</a>
        <a className={button} href="/api/data-migration/export">Export Full Workbook</a>
      </div>
      <div className="mt-3 space-y-2">
        {(["people", "publishers", "visits"] as const).map((kind) => <div key={kind} className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm font-medium capitalize">{kind}</span>
          <a className={button} href={`/api/data-migration/export?template=1&kind=${kind}`}>Download Template</a>
          <a className={button} href={`/api/data-migration/export?kind=${kind}`}>Export</a>
        </div>)}
      </div>
    </section>
    <ImportPublisherRoster />
    <ImportVisits />
    <section className={panel}>
      <h2 className="font-semibold">Import People</h2>
      <label className="mt-3 block text-sm font-medium">Excel Workbook
        <input key={source} type="file" accept=".xlsx" disabled={busy} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); }}
          className="mt-1 block w-full text-sm file:mr-3 file:rounded-lg file:border file:px-3 file:py-2" />
      </label>
      <p className="mt-2 text-xs text-slate-500">Use the People template or full export. Visits in a full workbook are linked to its People rows. Import publisher accounts separately first.</p>
      <button type="button" disabled={!file || busy} onClick={() => void process("preview")} className={`${button} mt-3`}>Preview Import</button>
      {preview && <div className="mt-4 space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <h3 className="font-semibold">Import Preview</h3>
        <p className="text-sm">{preview.people} People · {preview.visits} Visits · {preview.imageReferences} Image References</p>
        <p className="text-sm">{preview.duplicatePeople} Matching People · {preview.unresolvedPublishers} Unmatched Or Ambiguous Publishers</p>
        <p className="text-xs text-slate-500">Matching names within 20 metres link to the existing Person. Ambiguous matches require correction. Unmatched publishers remain unassigned.</p>
        {!!preview.issues.length && <details><summary className="cursor-pointer text-sm font-medium">Review Warnings (Up To 200)</summary>
          <ul className="mt-2 max-h-60 list-disc overflow-y-auto pl-5 text-sm">{preview.issues.map((issue,i) => <li key={i}>{issue}</li>)}</ul>
        </details>}
        <button type="button" disabled={busy} onClick={() => setDecision("submit")} className={primary}>Apply Import</button>
      </div>}
    </section>
    <section className={panel}>
      <div className="flex items-center justify-between"><h2 className="font-semibold">Import History</h2><button type="button" disabled={busy} onClick={() => void load()} className={button}>Refresh</button></div>
      <div className="mt-3 space-y-2">{!templateBatches.length && <p className="text-sm text-slate-500">No template imports yet.</p>}
        {templateBatches.map((b) => <article key={b.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <p className="font-medium">Template · <span className="capitalize">{b.status === "approved" ? "Applied" : b.status === "rejected" ? "Discarded" : "Pending"}</span></p>
          <p className="text-xs text-slate-500">{new Date(b.created_at).toLocaleString()} {b.requested_by === userId && "· Requested By You"}</p>
          {b.result && <p className="mt-1 text-xs text-slate-500">{b.result.people_created} People Created · {b.result.people_linked} Linked · {b.result.visits_created} Visits Created · {b.result.visits_skipped} Visits Skipped</p>}
          {b.status === "pending" && <div className="mt-2 flex gap-2"><button disabled={busy} onClick={() => void inspect(b.id)} className={primary}>Preview Pending Import</button><button disabled={busy} onClick={() => setDecision({ id: b.id, approve: false })} className={button}>Discard</button></div>}
          {b.status === "pending" && reviewPreview?.id === b.id && <div className="mt-3 space-y-2 rounded-xl border border-accent p-3">
            <p className="text-sm font-semibold">{reviewPreview.preview.people} People · {reviewPreview.preview.visits} Visits · {reviewPreview.preview.duplicatePeople} Matching People</p>
            <p className="text-xs">Unmatched Or Ambiguous Publishers: {reviewPreview.preview.unresolvedPublishers}</p>
            <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-xs">{reviewPreview.preview.issues.map((issue,i) => <li key={i}>{issue}</li>)}</ul>
            <button disabled={busy} onClick={() => setDecision({ id: b.id, approve: true })} className={primary}>Apply Pending Import</button>
          </div>}
        </article>)}
      </div>
    </section>
    <section className={panel}>
      <h2 className="font-semibold">Match Photos</h2>
      <p className="mt-1 text-sm text-slate-500">Choose an applied import to match its People to image files by filename.</p>
      <label className="mt-3 block text-sm font-medium">Imported Data
        <select value={photoBatch} disabled={busy} onChange={(event) => {
          setPhotoBatch(event.target.value); setPhotos([]); setMessage(""); setError("");
        }} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2 dark:border-slate-700 dark:bg-slate-950">
          <option value="">Select An Import</option>
          {photoBatches.map((batch) => <option key={batch.id} value={batch.id}>Import · {new Date(batch.created_at).toLocaleString()}</option>)}
        </select>
      </label>
      {photoBatch && <>
      <p className="mt-2 text-sm text-slate-500">Select the image folder. Files are compressed to WebP.</p>
      <input ref={(el) => { folder.current = el; if (el) el.setAttribute("webkitdirectory",""); }} type="file" multiple className="hidden"
        onChange={(e) => setPhotos(Array.from(e.target.files ?? []))} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => folder.current?.click()} className={button}>Choose Folder</button>
        <button type="button" disabled={busy || !photos.length} onClick={() => void uploadPhotos()} className={primary}>Upload Matched Photos</button>
        <button type="button" disabled={busy} onClick={() => { setPhotoBatch(""); setPhotos([]); }} className={button}>Close</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{progress || `${photos.length} Files Selected`}</p>
      </>}
    </section>
    {decision && <ConfirmDialog title={decision === "submit" ? "Apply Import?" : decision.approve ? "Apply Pending Import?" : "Discard Import?"}
      description={decision === "submit" || decision.approve ? "This will add or link People and Visits using the previewed workbook." : "This pending import will be discarded."}
      confirmLabel={decision === "submit" || decision.approve ? "Apply Import" : "Discard"}
      onCancel={() => setDecision(null)} onConfirm={() => { if (decision === "submit") void process("submit"); else void review(decision.id,decision.approve); }} />}
  </div>;
}
