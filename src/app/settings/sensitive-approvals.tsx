"use client";
import { roleLabel } from "@/lib/role-label";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
type Row = { id: string; requested_by: string | null; action: string; target_id: string | null; payload: Record<string, unknown>; created_at: string };
const labels: Record<string, string> = { "publisher.create": "Create account", "publisher.edit": "Edit account", "publisher.delete": "Delete account", "publisher.pin": "Regenerate PIN", "publisher.group": "Change group" };
export default function SensitiveApprovals({ viewerId, embedded = false, onCount, refreshToken = 0 }: { viewerId: string; embedded?: boolean; onCount?: (count: number) => void; refreshToken?: number }) {
  const client = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<Row[]>([]);
  const [groupNames, setGroupNames] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState("");
  const reload = useCallback(async () => {
    const { data, error: queryError } = await client.from("sensitive_change_requests").select("id, requested_by, action, target_id, payload, created_at").eq("status", "pending").order("created_at", { ascending: false });
    if (queryError) { setError("Could not load account approvals. Apply the latest database query."); return; }
    const list = (data ?? []) as Row[];
    setRows(list);
    onCount?.(list.length);
    const groupIds = Array.from(new Set(list.map((r) => r.payload.group_id).filter((id): id is string => typeof id === "string" && Boolean(id))));
    if (groupIds.length) {
      const { data: groups } = await client.from("groups").select("id, name").in("id", groupIds);
      setGroupNames(Object.fromEntries((groups ?? []).map((g) => [g.id, g.name])));
    } else setGroupNames({});
    const ids = Array.from(new Set(list.flatMap((r) => [r.requested_by, r.target_id]).filter((id): id is string => Boolean(id))));
    if (ids.length) {
      const { data: profiles } = await client.from("profiles").select("id, full_name").in("id", ids);
      setNames(Object.fromEntries((profiles ?? []).map((p) => [p.id, p.full_name])));
    }
  }, [client, onCount]);
  useEffect(() => { const timer = window.setTimeout(() => { void reload(); }, 0); const refresh = () => { void reload(); }; window.addEventListener("focus", refresh); return () => { window.clearTimeout(timer); window.removeEventListener("focus", refresh); }; }, [reload, refreshToken]);
  async function review(id: string, decision: "approve" | "reject") {
    setBusy(id); setError(""); setMessage(""); setPin("");
    try {
      const response = await fetch(`/api/approvals/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      const result = await response.json() as { error?: string; pin?: string; login_name?: string };
      if (!response.ok) setError(result.error ?? "Review failed.");
      else { setMessage(decision === "approve" ? "Change approved and applied." : "Request rejected."); if (result.pin) setPin(`${result.login_name ?? ""} — PIN: ${result.pin}`); }
      await reload();
    } catch { setError("Could not reach the approval service. Refresh before retrying."); }
    setBusy("");
  }
  if (embedded && rows.length === 0 && !error && !message && !pin) return null;
  return <section className={embedded ? "space-y-2" : "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"}>
    {!embedded && <h2 className="font-semibold">Account approvals ({rows.length})</h2>}
    {!embedded && <p className="mt-1 text-sm text-slate-500">Elders can approve publisher creation requests. Other account changes require another elder.</p>}
    {!embedded && <button type="button" onClick={() => void reload()} className="mt-3 rounded-lg border px-3 py-1.5 text-sm dark:border-slate-700">Refresh</button>}
    {message && <p role="status" className="mt-3 text-sm text-emerald-600">{message}</p>}
    {pin && <p className="mt-3 rounded-lg bg-emerald-50 p-3 font-mono text-sm text-emerald-900">New sign-in details: {pin} <button type="button" onClick={() => { void navigator.clipboard?.writeText(pin); }} className="ml-2 underline">Copy</button> <button type="button" onClick={() => setPin("")} className="ml-2 underline">Hide</button></p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    <div className="mt-4 space-y-3">{rows.map((r) => <article key={r.id} className="rounded-xl border p-3 dark:border-slate-700">
      <h3 className="font-medium">{labels[r.action] ?? r.action}</h3>
      <p className="text-sm">{r.target_id ? names[r.target_id] ?? "Account" : [r.payload.first_name, r.payload.last_name].filter(Boolean).join(" ")}</p>
      {r.action === "publisher.create" && <p className="text-sm">Role: {roleLabel(String(r.payload.role ?? "publisher"))} · Email: {String(r.payload.email || "None")}</p>}
      {r.action === "publisher.edit" && <p className="text-sm">New name {[r.payload.first_name, r.payload.last_name].filter(Boolean).join(" ")}</p>}
      {(r.action === "publisher.group" || r.action === "publisher.edit" || r.action === "publisher.create") && <p className="text-xs text-slate-500">Group: {r.payload.group_id ? groupNames[String(r.payload.group_id)] ?? "Unknown group" : "None"}</p>}
      <p className="mt-1 text-xs text-slate-500">Requested by {r.requested_by ? names[r.requested_by] ?? "Elder" : "Former account"} · {new Date(r.created_at).toLocaleString()}</p>
      {r.requested_by === viewerId && !(r.action === "publisher.create" && ["publisher", "ministerial_servant", "circuit_overseer"].includes(String(r.payload.role ?? "publisher"))) ? <p className="mt-2 text-xs text-slate-500">Another elder must review this request.</p> : <div className="mt-3 flex gap-2">
        <button disabled={Boolean(busy)} type="button" onClick={() => void review(r.id, "approve")} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white disabled:opacity-50">Approve</button>
        <button disabled={Boolean(busy)} type="button" onClick={() => void review(r.id, "reject")} className="rounded-lg border px-3 py-2 text-sm dark:border-slate-700">Reject</button>
      </div>}
    </article>)}</div>
  </section>;
}
