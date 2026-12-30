"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ACCOUNT_ROLES, type AccountRole } from "@/lib/account-roles";
import { roleLabel } from "@/lib/role-label";
import { getProfileNameParts } from "@/lib/profile-name";
import LoginNameField from "@/components/login-name-field";

type GroupOption = { id: string; name: string };

export default function EditPublisherButton({ publisherId, fullName, storedFirstName, storedLastName, loginName, groupId, groups, role, canManageElders }: { publisherId: string; fullName: string; storedFirstName: string | null; storedLastName: string | null; loginName: string | null; groupId: string | null; groups: GroupOption[]; role: string; canManageElders: boolean }) {
  const router = useRouter();
  const initialName = getProfileNameParts(fullName, storedFirstName, storedLastName);
  const [open, setOpen] = useState(false);
  const [firstName, setFirstName] = useState(initialName.firstName);
  const [editedLogin, setEditedLogin] = useState(loginName ?? "");
  const [lastName, setLastName] = useState(initialName.lastName);
  const [selectedRole, setSelectedRole] = useState(role as AccountRole);
  const [selectedGroupId, setSelectedGroupId] = useState(groupId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedLoginName, setSavedLoginName] = useState("");

  function openDialog() {
    const currentName = getProfileNameParts(fullName, storedFirstName, storedLastName);
    setFirstName(currentName.firstName);
    setEditedLogin(loginName ?? "");
    setLastName(currentName.lastName);
    setSelectedGroupId(groupId ?? "");
    setSelectedRole(role as AccountRole);
    setSavedLoginName("");
    setNotice("");
    setError("");
    setOpen(true);
  }

  async function savePublisher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const response = await fetch(`/api/publishers/${publisherId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ first_name: firstName, last_name: lastName, login_name: editedLogin, group_id: selectedRole === "circuit_overseer" ? null : selectedGroupId || null, role: selectedRole }),
    });
    const result = await response.json().catch(() => ({})) as { error?: string; pending?: boolean; publisher?: { login_name: string } };
    if (!response.ok) {
      setError(result.error ?? "Could not update this publisher.");
      setSaving(false);
      return;
    }
    if (result.pending) { setOpen(false); setSaving(false); setNotice("Change submitted for another elder’s approval."); return; }
    setSavedLoginName(result.publisher?.login_name ?? "");
    setSaving(false);
    invalidatePeopleCache();
    router.refresh();
  }

  return <>
    <button type="button" onClick={openDialog} className="w-full justify-center rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 sm:w-auto">Edit publisher</button>
    {notice && <p role="status" className="w-full rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300 sm:basis-full">{notice}</p>}
    {open && <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="edit-publisher-title" className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:p-6">
        <header className="flex items-start justify-between gap-3"><div><h3 id="edit-publisher-title" className="text-lg font-bold">{savedLoginName ? "Publisher updated" : "Edit publisher"}</h3><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Update their name and group assignment.</p></div><button type="button" disabled={saving} onClick={() => setOpen(false)} aria-label="Close edit publisher" className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800">×</button></header>
        {savedLoginName ? <div className="space-y-4"><p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm dark:border-emerald-900 dark:bg-emerald-950">Changes saved. Login name: <strong className="font-mono">{savedLoginName}</strong></p><div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800"><button type="button" onClick={() => setOpen(false)} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white">Done</button></div></div> : <form onSubmit={(event) => void savePublisher(event)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium">First name<input autoFocus required maxLength={80} value={firstName} onChange={(event) => setFirstName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" /></label><label className="block text-sm font-medium">Last name<input required maxLength={80} value={lastName} onChange={(event) => setLastName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" /></label></div>
          <label className="block text-sm font-medium">Account type<select value={selectedRole} onChange={(event) => { const value = event.target.value as AccountRole; setSelectedRole(value); if (value === "circuit_overseer") setSelectedGroupId(""); }} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">{ACCOUNT_ROLES.filter((r) => canManageElders || (r !== "admin" && role !== "admin") || r === role).map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}</select></label>
          {selectedRole !== "circuit_overseer" && <label className="block text-sm font-medium">Group<select value={selectedGroupId} onChange={(event) => setSelectedGroupId(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950"><option value="">No group</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>}
          <LoginNameField first={firstName} last={lastName} value={editedLogin} onChange={setEditedLogin} exclude={publisherId} blankKeepsCurrent />
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800"><button type="button" disabled={saving} onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium disabled:opacity-50 dark:border-slate-700">Cancel</button><button type="submit" disabled={saving} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save changes"}</button></div>
        </form>}
      </section>
    </div>}
  </>;
}
