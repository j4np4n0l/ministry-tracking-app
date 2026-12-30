"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Props = {
  visitId: string;
  personName: string;
  dateVisited: string;
  direct?: boolean;
};

export default function RequestVisitDeletion({ visitId, personName, dateVisited, direct = false }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submitRequest() {
    setPending(true);
    setError("");
    setMessage("");

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      setError("Your session has expired. Please sign in again.");
      setPending(false);
      return;
    }

    if (direct) {
      const { error: deleteError } = await supabase.rpc("delete_visit_directly", { p_visit_id: visitId });
      if (deleteError) { setError(deleteError.message); setPending(false); return; }
      setMessage("Visit deleted and recorded in the activity log.");
      setOpen(false); setPending(false); invalidatePeopleCache(); router.refresh(); return;
    }

    const { data: existing, error: lookupError } = await supabase
      .from("deletion_requests")
      .select("id")
      .eq("record_type", "visit")
      .eq("record_id", visitId)
      .eq("status", "pending")
      .maybeSingle();

    if (lookupError) {
      setError(lookupError.message);
      setPending(false);
      return;
    }

    if (existing) {
      setMessage("A deletion request for this visit is already pending.");
      setPending(false);
      setOpen(false);
      return;
    }

    const { error: insertError } = await supabase.from("deletion_requests").insert({
      record_type: "visit",
      record_id: visitId,
      requested_by: user.id,
      reason: reason.trim() || null,
      status: "pending",
    });

    if (insertError) {
      setError(insertError.code === "23505"
        ? "A deletion request for this visit is already pending."
        : insertError.message);
      setPending(false);
      return;
    }

    setMessage("Deletion request submitted for elder review.");
    setReason("");
    setOpen(false);
    setPending(false);
    invalidatePeopleCache(); router.refresh();
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => {
          setError("");
          setMessage("");
          setOpen((value) => !value);
        }}
        className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
      >
        <Trash2 size={15} /> {direct ? "Delete visit" : "Request deletion"}
      </button>

      {message && <p role="status" className="text-xs text-emerald-600 dark:text-emerald-400">{message}</p>}

      {open && (
        typeof document !== "undefined" && createPortal(
          <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) setOpen(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby={`visit-deletion-title-${visitId}`} className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div>
                <h3 id={`visit-deletion-title-${visitId}`} className="text-base font-semibold">{direct ? "Delete visit" : "Request visit deletion"}</h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {personName} · {dateVisited}. {direct ? "This visit will be deleted immediately and logged." : "An elder must approve this request before the visit is removed."}
                </p>
              </div>
              {!direct && <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Reason (optional)</span>
                <textarea
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={3}
                  maxLength={1000}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950"
                />
              </label>}
              {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button>
                <button type="button" disabled={pending} onClick={() => void submitRequest()} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">{pending ? "Working..." : direct ? "Delete visit" : "Submit request"}</button>
              </div>
            </section>
          </div>
          , document.body)
      )}
    </div>
  );
}
