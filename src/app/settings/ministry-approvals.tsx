"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Item = { id: string; label: string; kind: "visit" | "territory" };

export default function MinistryApprovals({ role, embedded = false, onCount, refreshToken = 0 }: { role: string; embedded?: boolean; onCount?: (count: number) => void; refreshToken?: number }) {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    if (role === "admin") {
      const { data, error: err } = await supabase.from("territory_assignment_requests")
        .select("id, territory_id, group_id").eq("status", "pending").order("created_at");
      if (err) { setError(err.message); setLoading(false); return; }
      const [territories, groups] = await Promise.all([
        supabase.from("territories").select("id, name"),
        supabase.from("groups").select("id, name"),
      ]);
      if (territories.error || groups.error) { setError("Could not load territory details."); setLoading(false); return; }
      const t = new Map((territories.data ?? []).map((x) => [x.id, x.name]));
      const g = new Map((groups.data ?? []).map((x) => [x.id, x.name]));
      onCount?.((data ?? []).length);
      setItems((data ?? []).map((x) => ({ id: x.id, kind: "territory", label: `${t.get(x.territory_id) ?? "Territory"} · ${g.get(x.group_id) ?? "Group"}` })));
    } else {
      const { data, error: err } = await supabase.from("deletion_requests").select("id, record_id")
        .eq("record_type", "visit").eq("status", "pending").order("created_at");
      if (err) { setError(err.message); setLoading(false); return; }
      const ids = (data ?? []).map((x) => x.record_id);
      const visits = ids.length ? await supabase.from("visits").select("id, date_visited, contact_id").in("id", ids) : { data: [], error: null };
      const contactIds = (visits.data ?? []).map((x) => x.contact_id);
      const contacts = contactIds.length ? await supabase.from("contacts").select("id, contact_name").in("id", contactIds) : { data: [], error: null };
      if (visits.error || contacts.error) { setError("Could not load visit details."); setLoading(false); return; }
      const names = new Map((contacts.data ?? []).map((x) => [x.id, x.contact_name]));
      const labels = new Map((visits.data ?? []).map((x) => [x.id, `${names.get(x.contact_id) ?? "Person"} · ${x.date_visited}`]));
      onCount?.((data ?? []).length);
      setItems((data ?? []).map((x) => ({ id: x.id, kind: "visit", label: labels.get(x.record_id) ?? "Visit" })));
    }
    setLoading(false);
  }, [role, supabase, onCount]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load, refreshToken]);
  async function review(item: Item, decision: "approved" | "rejected") {
    setBusy(true); setError("");
    const { error: err } = item.kind === "territory"
      ? await supabase.rpc("review_territory_assignment", { p_request: item.id, p_decision: decision })
      : await supabase.rpc("review_servant_visit_deletion", { request_id: item.id, decision });
    if (err) setError(err.message);
    else await load();
    setBusy(false);
  }
  if (embedded && !items.length && !error) return null;
  return <section className={embedded ? "space-y-2" : "rounded-2xl border border-slate-200 p-5 dark:border-slate-800 dark:bg-slate-900"}>
    {!embedded && <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{role === "admin" ? "Territory assignment requests" : `Pending approvals (${items.length})`}</h2><button type="button" onClick={() => void load()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700">Refresh</button></div>}
    {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    {loading ? <p className="mt-3 text-sm">Loading…</p> : !items.length ? <p className="mt-3 text-sm text-slate-500">No pending requests.</p> :
      <ul className="mt-3 space-y-2">{items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <span className="text-sm font-medium">{item.kind === "territory" ? "Territory assignment" : "Visit deletion"} · {item.label}</span><div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => void review(item, "approved")} className="rounded-lg bg-accent px-3 py-2 text-sm text-white disabled:opacity-50">{item.kind === "visit" ? "Delete visit" : "Approve"}</button>
          <button type="button" disabled={busy} onClick={() => void review(item, "rejected")} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">Reject</button>
        </div></li>)}</ul>}
  </section>;
}
