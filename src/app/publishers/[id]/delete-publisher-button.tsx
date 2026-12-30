"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function DeletePublisherButton({ publisherId, publisherName, isAdminAccount = false }: { publisherId: string; publisherName: string; isAdminAccount?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function deletePublisher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleting(true);
    setError("");
    const response = await fetch(`/api/publishers/${publisherId}`, { method: "DELETE" });
    const result = await response.json().catch(() => ({})) as { error?: string; pending?: boolean };
    if (!response.ok) {
      setError(result.error ?? "Could not delete this publisher.");
      setDeleting(false);
      return;
    }
    if (result.pending) { setOpen(false); setDeleting(false); setNotice("Deletion submitted for another elder’s approval."); return; }
    router.replace("/publishers");
    invalidatePeopleCache();
    router.refresh();
  }

  const canDelete = confirmation.trim().toLocaleLowerCase() === publisherName.trim().toLocaleLowerCase();

  return <>
    <button type="button" onClick={() => { setError(""); setNotice(""); setConfirmation(""); setOpen(true); }} className="w-full justify-center rounded-xl border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950 sm:w-auto">Delete publisher</button>
    {notice && <p role="status" className="w-full rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300 sm:basis-full">{notice}</p>}
    {open && <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !deleting) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="delete-publisher-title" className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:p-6">
        <header><h3 id="delete-publisher-title" className="text-lg font-bold">Delete {isAdminAccount ? "elder and publisher" : "publisher"}?</h3><p className="mt-2 text-sm text-slate-500 dark:text-slate-400">This permanently removes {publisherName}&apos;s {isAdminAccount ? "elder and publisher account" : "publisher account"} and sign-in. Their People will be unassigned. Visit, territory, and request history will remain, with this publisher removed from its attribution.</p></header>
        <form onSubmit={(event) => void deletePublisher(event)} className="space-y-4">
          <label className="block text-sm font-medium">Type <span className="font-semibold">{publisherName}</span> to confirm<input autoFocus value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-red-500 dark:border-slate-700 dark:bg-slate-950" /></label>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800"><button type="button" disabled={deleting} onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium disabled:opacity-50 dark:border-slate-700">Cancel</button><button type="submit" disabled={deleting || !canDelete} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{deleting ? "Deleting…" : "Permanently delete"}</button></div>
        </form>
      </section>
    </div>}
  </>;
}
