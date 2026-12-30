"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Trash2, X } from "lucide-react";

type Props = {
  contactId: string;
  contactName: string;
  direct?: boolean;
};

export default function RequestContactDeletion({
  contactId,
  contactName,
  direct = false,
}: Props) {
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

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setError("Your session has expired. Please sign in again.");
      setPending(false);
      return;
    }
    if (direct) {
      const { error: deleteError } = await supabase.rpc("delete_person_as_owner", { p_person: contactId });
      if (deleteError) { setError(deleteError.message); setPending(false); return; }
      setOpen(false); setPending(false); router.push("/contacts"); invalidatePeopleCache(); router.refresh(); return;
    }

    const { data: existing, error: lookupError } = await supabase
      .from("deletion_requests")
      .select("id")
      .eq("record_type", "contact")
      .eq("record_id", contactId)
      .eq("status", "pending")
      .maybeSingle();

    if (lookupError) {
      setError(lookupError.message);
      setPending(false);
      return;
    }

    if (existing) {
      setMessage("");
      setReason("");
      setPending(false);
      setOpen(false);
      invalidatePeopleCache(); router.refresh();
      return;
    }

    const { error: insertError } = await supabase
      .from("deletion_requests")
      .insert({
        record_type: "contact",
        record_id: contactId,
        requested_by: user.id,
        reason: reason.trim() || null,
        status: "pending",
      });

    if (insertError) {
      if (insertError.code === "23505") {
        setReason("");
        setOpen(false);
        invalidatePeopleCache(); router.refresh();
      } else {
        setError(insertError.message);
      }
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
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => {
          setError("");
          setMessage("");
          setOpen((value) => !value);
        }}
        className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
      >
        <Trash2 size={15} />
        {direct ? "Delete Person" : "Request deletion"}
      </button>

      {message && (
        <p className="text-sm text-emerald-600 dark:text-emerald-400">
          {message}
        </p>
      )}

      {open && (
        createPortal(
          <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) setOpen(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="request-contact-deletion-title" className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 id="request-contact-deletion-title" className="text-base font-semibold">{direct ? "Delete Person?" : "Request deletion"}</h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {direct ? `Delete ${contactName} immediately. People with visit history must have their visits removed first.` : `Submit a request to delete ${contactName}. An elder must review and approve it before the record is removed.`}
                  </p>
                </div>
                <button type="button" disabled={pending} onClick={() => setOpen(false)} aria-label="Close deletion request" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"><X size={18} /></button>
              </div>

              <form onSubmit={(event) => { event.preventDefault(); void submitRequest(); }} className="space-y-4">
                {!direct && <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Reason (optional)</span>
                  <textarea
                    autoFocus
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    rows={3}
                    maxLength={1000}
                    placeholder="Why should this person be deleted?"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>}

                {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

                <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium disabled:opacity-50 dark:border-slate-700">Cancel</button>
                  <button type="submit" disabled={pending} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
                    {pending ? "Processing..." : direct ? "Delete Person" : "Submit request"}
                  </button>
                </div>
              </form>
            </section>
          </div>,
          document.body
        )
      )}
    </div>
  );
}
