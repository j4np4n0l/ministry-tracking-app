"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Bug, Lightbulb, MessageSquarePlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Kind = "feature" | "bug";
type Status = "open" | "reviewing" | "resolved" | "closed";
type Feedback = {
  id: string; author_id: string | null; kind: Kind; title: string; details: string;
  status: Status; created_at: string; profiles: { full_name: string } | null;
};
const statuses: Status[] = ["open", "reviewing", "resolved", "closed"];
const statusLabels: Record<Status, string> = { open: "Open", reviewing: "Reviewing", resolved: "Resolved", closed: "Closed" };
const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";
const panel = "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900";

export default function FeedbackWorkspace({ userId, isElder }: { userId: string; isElder: boolean }) {
  const client = useMemo(() => createClient(), []);
  const [items, setItems] = useState<Feedback[]>([]);
  const [kind, setKind] = useState<Kind | null>(null);
  const [inboxKind, setInboxKind] = useState<Kind>("feature");
  const [statusFilter, setStatusFilter] = useState<"all" | Status>("all");
  const request = useRef(0);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async (offset = 0) => {
    const currentRequest = ++request.current;
    setLoading(true);
    const rows: Feedback[] = [];
    const selectedStatuses = statusFilter === "all" ? statuses : [statusFilter];
    const counts = await Promise.all(selectedStatuses.map((status) => client.from("app_feedback")
      .select("id", { count: "exact", head: true }).eq("kind", inboxKind).eq("status", status)));
    if (currentRequest !== request.current) return;
    if (counts.some((result) => result.error)) {
      setLoading(false); setError("Could not load feedback. Check the feedback database query."); return;
    }
    const total = counts.reduce((sum, result) => sum + (result.count ?? 0), 0);
    let skip = offset;
    for (const [index, status] of selectedStatuses.entries()) {
      const count = counts[index].count ?? 0;
      if (skip >= count) { skip -= count; continue; }
      const remaining = 50 - rows.length;
      if (!remaining) break;
      const { data, error: queryError } = await client.from("app_feedback")
        .select("id, author_id, kind, title, details, status, created_at, profiles(full_name)")
        .eq("kind", inboxKind).eq("status", status)
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(skip, skip + remaining - 1);
      if (currentRequest !== request.current) return;
      if (queryError) { setLoading(false); setError("Could not load feedback. Check the feedback database query."); return; }
      rows.push(...((data ?? []) as unknown as Feedback[]).slice(0, remaining));
      skip = 0;
    }
    setLoading(false);
    setItems((current) => offset ? [...current, ...rows] : rows);
    setMore(offset + rows.length < total);
  }, [client, inboxKind, statusFilter]);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!kind || !title.trim() || !details.trim()) return;
    setBusy(true); setError(""); setMessage("");
    const { error: saveError } = await client.from("app_feedback").insert({ author_id: userId, kind, title: title.trim(), details: details.trim() });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setKind(null); setTitle(""); setDetails(""); setMessage("Feedback Submitted.");
    setStatusFilter("all");
    setInboxKind(kind);
    if (inboxKind === kind && statusFilter === "all") await load();
  }

  async function updateStatus(id: string, status: Status) {
    setBusy(true); setError(""); setMessage("");
    const { error: updateError } = await client.rpc("update_feedback_status", { p_id: id, p_status: status });
    setBusy(false);
    if (updateError) { setError(updateError.message); return; }
    setMessage("Status Updated.");
    await load();
  }

  return <div className="mx-auto max-w-5xl space-y-5">
    <header><h2 className="text-2xl font-bold">Feedback</h2><p className="mt-1 text-sm text-slate-500">Request Features, Report Bugs, and Track Updates.</p></header>
    <section className={panel}>
      <h3 className="flex items-center gap-2 font-semibold"><MessageSquarePlus size={18} className="text-accent" /> Submit Feedback</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => { setKind("feature"); setError(""); setMessage(""); }} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white"><Lightbulb size={16} /> Request a Feature</button>
        <button type="button" onClick={() => { setKind("bug"); setError(""); setMessage(""); }} className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold dark:border-slate-700"><Bug size={16} /> Report a Bug</button>
      </div>
    </section>
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-600">{message}</p>}
    <section className={panel}>
      <h3 className="font-semibold">{isElder ? "Feedback Inbox" : "My Submissions"}</h3>
      <p className="mt-1 text-xs text-slate-500">{isElder ? "Review submissions from all users." : "Only you and elders can view your submissions."}</p>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Feedback Type">
        {(["feature", "bug"] as Kind[]).map((type) => <button key={type} type="button" aria-pressed={inboxKind === type}
          onClick={() => { if (type !== inboxKind) { setItems([]); setError(""); setInboxKind(type); } }}
          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${inboxKind === type ? "border-accent bg-accent-soft text-accent" : "dark:border-slate-700"}`}>
          {type === "feature" ? <Lightbulb size={16} /> : <Bug size={16} />}{type === "feature" ? "Feature Requests" : "Bug Reports"}
        </button>)}
      </div>
      <label className="mt-4 flex flex-wrap items-center gap-2 text-sm font-medium">Status Filter
        <select value={statusFilter} onChange={(e) => { setItems([]); setStatusFilter(e.target.value as "all" | Status); }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
          <option value="all">All Statuses</option>
          {statuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
        </select>
      </label>
      <p className="mt-2 text-xs text-slate-500">Open First, Then Reviewing, Resolved, and Closed. Newest First Within Each Status.</p>
      <div className="mt-4 space-y-3">
        {loading && !items.length ? <p className="text-sm text-slate-500">Loading…</p> : !items.length ? <p className="text-sm text-slate-500">No Submissions Yet.</p> : items.map((item) => <article key={item.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="text-xs text-accent">{item.kind === "feature" ? "Feature Request" : "Bug Report"}</p><h4 className="font-semibold">{item.title}</h4></div>
            {isElder ? <select aria-label="Feedback Status" disabled={busy} value={item.status} onChange={(e) => void updateStatus(item.id, e.target.value as Status)} className="rounded-lg border bg-transparent px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-950">{statuses.map((s) => <option key={s} value={s}>{statusLabels[s]}</option>)}</select> : <span className="rounded-lg bg-accent-soft px-2 py-1 text-xs text-accent">{statusLabels[item.status]}</span>}
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.details}</p>
          <p className="mt-2 text-xs text-slate-500">{item.author_id === userId ? "You" : item.profiles?.full_name ?? "Former User"} · {new Date(item.created_at).toLocaleString()}</p>
        </article>)}
      </div>
      {more && <button type="button" disabled={loading} onClick={() => void load(items.length)} className="mt-4 rounded-xl border px-3 py-2 text-sm dark:border-slate-700">{loading ? "Loading…" : "Load More"}</button>}
    </section>
    {kind && <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="feedback-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
        <h3 id="feedback-title" className="text-lg font-semibold">{kind === "feature" ? "Request a Feature" : "Report a Bug"}</h3>
        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <label className="block text-sm font-medium">Title<input autoFocus required maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} className={field} /></label>
          <label className="block text-sm font-medium">Details<textarea required maxLength={10000} rows={5} value={details} onChange={(e) => setDetails(e.target.value)} placeholder={kind === "bug" ? "What happened? Include steps to reproduce it." : "Describe the feature and how it would help."} className={field} /></label>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => { setKind(null); setError(""); }} className="rounded-xl border px-3 py-2 text-sm dark:border-slate-700">Cancel</button><button disabled={busy} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white">{busy ? "Submitting…" : "Submit"}</button></div>
        </form>
      </section>
    </div>}
  </div>;
}
