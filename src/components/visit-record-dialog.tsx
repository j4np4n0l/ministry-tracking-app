"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";
import { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Pencil, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CalendarDateInput from "@/components/calendar-date-input";
import PublisherPicker from "@/components/publisher-picker";

export type VisitPublisher = { id: string | null; name: string };
export type VisitDetails = {
  id: string; personName: string; date: string; topic: string | null;
  bibleText: string | null; remarks: string | null; creatorId: string | null;
  publishers: VisitPublisher[];
};
export type VisitEdit = { date: string; topic: string | null; bibleText: string | null; remarks: string | null; publisherIds: string[] };

export default function VisitRecordDialog({ visit, availablePublishers, mode = "edit", onSaved, readOnly = false }: {
  visit: VisitDetails; availablePublishers: { id: string; full_name: string }[];
  mode?: "edit" | "notes"; readOnly?: boolean; onSaved?: (edit: VisitEdit) => void;
}) {
  const router = useRouter();
  const client = useMemo(() => createClient(), []);
  const [view, setView] = useState<"details" | "edit" | null>(null);
  const [date, setDate] = useState(visit.date);
  const [topic, setTopic] = useState("");
  const [bibleText, setBibleText] = useState("");
  const [remarks, setRemarks] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  function open(next: "details" | "edit") {
    setDate(visit.date); setTopic(visit.topic ?? ""); setBibleText(visit.bibleText ?? "");
    setRemarks(visit.remarks ?? ""); setSelected(visit.publishers.flatMap((p) => p.id && p.id !== visit.creatorId ? [p.id] : []));
    setError(""); setNotice(""); setView(next);
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    const { error: updateError } = await client.rpc("edit_visit_record", {
      p_visit_id: visit.id, p_date: date, p_topic: topic, p_bible_text: bibleText,
      p_remarks: remarks, p_participants: selected,
    });
    setSaving(false);
    if (updateError) { setError(updateError.message); return; }
    onSaved?.({ date, topic: topic.trim() || null, bibleText: bibleText.trim() || null, remarks: remarks.trim() || null, publisherIds: selected });
    setView(null); setNotice("Visit updated."); invalidatePeopleCache(); router.refresh();
  }
  const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950";
  return <>
    <button type="button" onClick={() => open(mode === "notes" ? "details" : "edit")}
      className={mode === "notes" ? "block w-full text-left text-slate-700 hover:underline dark:text-white" : "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium dark:border-slate-700"}>
      {mode === "notes" ? <span className="line-clamp-2">{visit.remarks || "View visit details"}</span> : <><Pencil size={15} /> Edit visit</>}
    </button>
    {notice && <span role="status" className="text-xs text-emerald-600 dark:text-emerald-300">{notice}</span>}
    {view && createPortal(<div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setView(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby={`visit-dialog-${visit.id}`} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <header className="mb-4 flex items-start justify-between gap-3">
          <div><h2 id={`visit-dialog-${visit.id}`} className="text-lg font-bold">{view === "edit" ? "Edit visit" : "Visit details"}</h2><p className="text-sm text-slate-500">{visit.personName}</p></div>
          <button type="button" aria-label="Close visit dialog" disabled={saving} onClick={() => setView(null)}><X size={20} /></button>
        </header>
        {view === "details" ? <div className="space-y-3 text-sm">
          <p><strong>Date</strong> · {new Date(`${visit.date}T00:00:00`).toLocaleDateString("en-PH", { dateStyle: "long" })}</p>
          <p><strong>Topic</strong> · {visit.topic || "Not recorded"}</p>
          <p><strong>Bible text</strong> · {visit.bibleText || "Not recorded"}</p>
          <p><strong>Publishers</strong> · {visit.publishers.map((p) => p.name).join(", ") || "Not recorded"}</p>
          <div><strong>Notes</strong><p className="mt-1 whitespace-pre-wrap break-words">{visit.remarks || "No notes"}</p></div>
          {!readOnly && <button type="button" onClick={() => open("edit")} className="rounded-xl bg-accent px-4 py-2 text-white">Edit visit</button>}
        </div> : <form onSubmit={(event) => void save(event)} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium">Visit date</label><CalendarDateInput label="Visit date" value={date} onChange={setDate} required /></div>
          <label className="block text-sm font-medium">Topic<input value={topic} onChange={(e) => setTopic(e.target.value)} className={field} /></label>
          <label className="block text-sm font-medium">Bible text<input value={bibleText} onChange={(e) => setBibleText(e.target.value)} className={field} /></label>
          <label className="block text-sm font-medium">Notes<textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={5} className={field} /></label>
          <fieldset><legend className="text-sm font-medium">Additional publishers</legend>
            <div className="mt-2"><PublisherPicker publishers={availablePublishers.filter((p) => p.id !== visit.creatorId)}
              selected={selected} onToggle={(id) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} /></div>
          </fieldset>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setView(null)} className="rounded-xl border px-4 py-2 dark:border-slate-700">Cancel</button>
            <button type="submit" disabled={saving} className="rounded-xl bg-accent px-4 py-2 text-white disabled:opacity-50">{saving ? "Saving…" : "Save changes"}</button></div>
        </form>}
      </section>
    </div>, document.body)}
  </>;
}
