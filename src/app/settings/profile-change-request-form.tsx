"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getProfileNameParts } from "@/lib/profile-name";

type PendingRequest = { id: string; requested_full_name: string; created_at: string };

export default function ProfileChangeRequestForm({ publisherId, fullName, storedFirstName, storedLastName, role, email }: { publisherId: string; fullName: string; storedFirstName: string | null; storedLastName: string | null; role: string; email: string }) {
  const supabase = useMemo(() => createClient(), []);
  const nameParts = getProfileNameParts(fullName, storedFirstName, storedLastName);
  const [firstName, setFirstName] = useState(nameParts.firstName);
  const [lastName, setLastName] = useState(nameParts.lastName);
  const [profileEmail, setProfileEmail] = useState(email);
  const [pending, setPending] = useState<PendingRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let mounted = true;
    async function loadPending() {
      const { data, error: queryError } = await supabase.from("profile_change_requests").select("id, requested_full_name, created_at").eq("requested_by", publisherId).eq("status", "pending").maybeSingle();
      if (!mounted) return;
      if (queryError) setError("Could not load profile change request status. Apply the notifications migration and try again.");
      else setPending(data);
      setLoading(false);
    }
    void loadPending();
    return () => { mounted = false; };
  }, [publisherId, supabase]);

  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requestedFullName = `${firstName.trim()} ${lastName.trim()}`.trim().replace(/\s+/g, " ");
    if (requestedFullName.length < 2) { setError("Enter your first and last name."); return; }
    if (firstName.trim() === nameParts.firstName && lastName.trim() === nameParts.lastName && requestedFullName === fullName.trim() && profileEmail.trim().toLowerCase() === email.toLowerCase()) { setError("Your profile has not changed."); return; }

    setSaving(true); setError(""); setNotice("");
    if (role === "admin") {
      const { error: saveError } = await supabase.rpc("update_own_elder_profile", { p_first: firstName.trim(), p_last: lastName.trim(), p_email: profileEmail.trim() || null });
      setSaving(false);
      if (saveError) { setError(saveError.message); return; }
      window.location.reload();
      return;
    }
    const { data, error: insertError } = await supabase.from("profile_change_requests").insert({ requested_by: publisherId, requested_full_name: requestedFullName, requested_first_name: firstName.trim().replace(/\s+/g, " "), requested_last_name: lastName.trim().replace(/\s+/g, " "), requested_email: profileEmail.trim().toLowerCase() || null, email_change_included: true }).select("id, requested_full_name, created_at").single();
    if (insertError || !data) {
      setError(insertError?.code === "23505" ? "You already have a profile change request waiting for approval." : "Could not submit your profile change request. Please try again.");
    } else {
      setPending(data);
      setNotice("Your profile change request was sent to the elders for approval.");
    }
    setSaving(false);
  }

  if (loading) return <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">Loading profile request status…</p>;

  return <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="text-sm font-semibold">Profile information</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{role === "admin" ? "Update your own profile." : "Profile changes need an elder’s approval."}</p></div>
      <button type="button" disabled={Boolean(pending)} onClick={() => { setError(""); setNotice(""); setOpen(true); }} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">{pending ? "Edit request pending" : "Edit profile"}</button>
    </div>
    {pending && <p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950">Your requested name, <strong>{pending.requested_full_name}</strong>, is waiting for elder approval.</p>}
    {notice && <p role="status" className="mt-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    {open && !pending && <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="profile-edit-title" className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:p-6">
        <header><h3 id="profile-edit-title" className="text-lg font-bold">Edit profile</h3><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{role === "admin" ? "Your changes will be saved immediately." : "Your changes will be sent to an elder for approval."}</p></header>
        <form onSubmit={(event) => void submitRequest(event)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">First name<input autoFocus required maxLength={80} value={firstName} onChange={(event) => setFirstName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" /></label>
            <label className="block text-sm font-medium">Last name<input required maxLength={80} value={lastName} onChange={(event) => setLastName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" /></label>
          </div>
          <label className="block text-sm font-medium">Contact email (optional)<input type="email" maxLength={254} value={profileEmail} onChange={(event) => setProfileEmail(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" /><span className="mt-1 block text-xs font-normal text-slate-500">For contact information. Your PIN login stays the same.</span></label>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
            <button type="button" disabled={saving} onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium disabled:opacity-50 dark:border-slate-700">Cancel</button>
            <button type="submit" disabled={saving} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Submitting…" : (role === "admin" ? "Save changes" : "Request changes")}</button>
          </div>
        </form>
      </section>
    </div>}
  </div>;
}
