"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import CongregationPhotoSettings from "./congregation-photo-settings";
import { elderWording } from "@/lib/role-label";
import { useRouter } from "next/navigation";

export default function CongregationNameSettings({ currentName, photoPath, owner }: { currentName: string; photoPath: string | null; owner: boolean }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [name, setName] = useState(currentName);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let mounted = true;
    async function loadPending() {
      const { data, error } = await supabase.from("congregation_name_requests").select("id").eq("status", "pending").limit(1);
      if (mounted && !error) setPending(Boolean(data?.length));
    }
    void loadPending();
    const refresh = () => { void loadPending(); };
    window.addEventListener("congregation-approvals-updated", refresh);
    window.addEventListener("congregation-requests-refreshed", refresh);
    return () => { mounted = false; window.removeEventListener("congregation-approvals-updated", refresh); window.removeEventListener("congregation-requests-refreshed", refresh); };
  }, [supabase]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    const { error } = await supabase.rpc("request_congregation_name", { new_name: name.trim() });
    if (error) {
      setError(error.code === "23505" ? "A congregation name request is already pending." : elderWording(error.message));
    } else {
      setPending(!owner);
      setOpen(false);
      setNotice(owner ? "Congregation name updated." : "Request sent. Another elder must approve the new name.");
      if (owner) router.refresh();
      window.dispatchEvent(new Event("congregation-approvals-updated"));
    }
    setSaving(false);
  }

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
    <h2 className="font-semibold">Congregation settings</h2>
    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">The congregation name appears throughout the workspace.</p>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs text-slate-500 dark:text-slate-400">Current congregation name</p><p className="mt-1 font-medium">{currentName}</p></div>
      <button type="button" disabled={pending && !owner} onClick={() => { setName(currentName); setError(""); setNotice(""); setOpen(true); }} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-slate-700">{owner ? "Change name" : pending ? "Approval pending" : "Request name change"}</button>
    </div>
    <CongregationPhotoSettings key={photoPath ?? "no-photo"} initialPath={photoPath} />
    {notice && <p role="status" className="mt-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    {error && !open && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    {open && <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="congregation-name-title" className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <h3 id="congregation-name-title" className="text-lg font-semibold">{owner ? "Change congregation name" : "Request congregation name change"}</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400">{owner ? "Your change takes effect immediately." : "A different elder must approve this change before it takes effect."}</p>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <label className="block text-sm font-medium">New congregation name<input autoFocus required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" /></label>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">Cancel</button><button disabled={saving} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : owner ? "Save changes" : "Send request"}</button></div>
        </form>
      </section>
    </div>}
  </section>;
}
