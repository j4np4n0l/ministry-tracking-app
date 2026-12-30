"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import { useMemo, useState, type FormEvent } from "react";
import { Check, Pencil, Plus, Users, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Group = { id: string; name: string; created_at: string };
type Publisher = { id: string; full_name: string; group_id: string | null };

type Props = {
  role: string;
  groups: Group[];
  publishers: Publisher[];
  territoryCounts: Record<string, number>;
  loadError: string | null;
};

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950";

export default function GroupsManager({ role, groups: initialGroups, publishers: initialPublishers, territoryCounts, loadError }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const canManage = role === "admin";
  const [groups, setGroups] = useState(initialGroups);
  const [publishers, setPublishers] = useState(initialPublishers);
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [publisherSelections, setPublisherSelections] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingNewGroup, setSavingNewGroup] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const groupNames = useMemo(() => new Map(groups.map((group) => [group.id, group.name])), [groups]);

  function duplicateName(name: string, exceptId?: string) {
    return groups.some((group) => group.id !== exceptId && group.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
  }

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    setError("");
    setNotice("");
    if (!name) return setError("Enter a group name.");
    if (duplicateName(name)) return setError("A group with this name already exists.");

    setSavingNewGroup(true);
    const { data, error: insertError } = await supabase.from("groups").insert({ name }).select("id, name, created_at").single();
    if (insertError || !data) {
      setError(insertError?.message ?? "Unable to create this group.");
    } else {
      setGroups((current) => [...current, data as Group].sort((a, b) => a.name.localeCompare(b.name)));
      setNewName("");
      setNotice(`Group “${name}” created. You can now assign publishers and territories to it.`);
    }
    setSavingNewGroup(false);
  }

  function startRename(group: Group) {
    setRenamingId(group.id);
    setRenameValue(group.name);
    setError("");
    setNotice("");
  }

  async function saveRename(event: FormEvent<HTMLFormElement>, group: Group) {
    event.preventDefault();
    const name = renameValue.trim();
    setError("");
    setNotice("");
    if (!name) return setError("Enter a group name.");
    if (duplicateName(name, group.id)) return setError("A group with this name already exists.");

    setBusyId(group.id);
    const { data, error: updateError } = await supabase.from("groups").update({ name }).eq("id", group.id).select("id, name, created_at").single();
    if (updateError || !data) {
      setError(updateError?.message ?? "Unable to rename this group.");
    } else {
      setGroups((current) => current.map((item) => item.id === group.id ? data as Group : item).sort((a, b) => a.name.localeCompare(b.name)));
      setRenamingId(null);
      setNotice(`Group renamed to “${name}”.`);
    }
    setBusyId(null);
  }

  async function setPublisherGroup(publisherId: string, groupId: string | null, groupName?: string) {
    setError("");
    setNotice("");
    setBusyId(publisherId);
    const response = await fetch(`/api/publishers/${publisherId}/group`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: groupId }) });
    const result = await response.json().catch(() => ({})) as { error?: string; pending?: boolean };
    if (!response.ok) setError(result.error ?? "Could not submit the group change.");
    else if (result.pending) {
      setPublisherSelections((current) => ({ ...current, [groupId ?? ""]: "" }));
      setNotice("Group change submitted for another elder’s approval.");
    } else {
      invalidatePeopleCache();
      const publisherName = publishers.find((item) => item.id === publisherId)?.full_name ?? "Publisher";
      setPublishers((current) => current.map((item) => item.id === publisherId ? { ...item, group_id: groupId } : item));
      setNotice(groupId ? `${publisherName} added to ${groupName ?? "the group"}.` : `${publisherName} removed from the group.`);
    }
    setBusyId(null);
  }

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold tracking-tight">Groups</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Organize publishers into groups and assign territories to each group.</p>
      </header>

      {loadError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">Some group information could not be loaded: {loadError}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">{notice}</p>}

      {canManage && (
        <form onSubmit={createGroup} className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row">
          <label className="sr-only" htmlFor="new-group-name">Group name</label>
          <input id="new-group-name" value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={120} placeholder="New group name" className={`${inputClass} flex-1`} />
          <button type="submit" disabled={savingNewGroup} className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus size={17} />{savingNewGroup ? "Creating..." : "Create group"}</button>
        </form>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map((group) => {
          const members = publishers.filter((publisher) => publisher.group_id === group.id);
          const availablePublishers = publishers.filter((publisher) => publisher.group_id !== group.id);
          const isRenaming = renamingId === group.id;
          return (
            <section key={group.id} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
              <header className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {isRenaming ? (
                    <form onSubmit={(event) => void saveRename(event, group)} className="flex gap-2">
                      <label className="sr-only" htmlFor={`rename-group-${group.id}`}>Rename group</label>
                      <input id={`rename-group-${group.id}`} autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={120} className={inputClass} />
                      <button type="submit" disabled={busyId === group.id} aria-label="Save group name" className="rounded-xl bg-accent p-2.5 text-white disabled:opacity-50"><Check size={18} /></button>
                      <button type="button" onClick={() => setRenamingId(null)} aria-label="Cancel rename" className="rounded-xl border border-slate-200 p-2.5 dark:border-slate-700"><X size={18} /></button>
                    </form>
                  ) : <h3 className="truncate text-lg font-semibold">{group.name}</h3>}
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{members.length} publisher{members.length === 1 ? "" : "s"} · {territoryCounts[group.id] ?? 0} territor{territoryCounts[group.id] === 1 ? "y" : "ies"}</p>
                </div>
                {canManage && !isRenaming && <button type="button" onClick={() => startRename(group)} aria-label={`Rename ${group.name}`} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:text-accent dark:border-slate-700"><Pencil size={16} /></button>}
              </header>

              <div>
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Users size={16} className="text-accent" /> Publishers</h4>
                {members.length ? <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {members.map((publisher) => <li key={publisher.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span>{publisher.full_name}</span>{canManage && <button type="button" disabled={busyId === publisher.id} onClick={() => void setPublisherGroup(publisher.id, null)} className="text-xs font-medium text-slate-500 hover:text-red-600 disabled:opacity-50">Remove</button>}</li>)}
                </ul> : <p className="text-sm text-slate-500">No publishers are in this group yet.</p>}
              </div>

              {canManage && <form onSubmit={(event) => { event.preventDefault(); const publisherId = publisherSelections[group.id] ?? ""; if (publisherId) void setPublisherGroup(publisherId, group.id, group.name); }} className="flex flex-col gap-2 border-t border-slate-100 pt-3 dark:border-slate-800 sm:flex-row">
                <label className="sr-only" htmlFor={`publisher-for-${group.id}`}>Choose a publisher for {group.name}</label>
                <select id={`publisher-for-${group.id}`} value={publisherSelections[group.id] ?? ""} onChange={(event) => setPublisherSelections((current) => ({ ...current, [group.id]: event.target.value }))} className={`${inputClass} flex-1`}>
                  <option value="">Choose a publisher to add</option>
                  {availablePublishers.map((publisher) => <option key={publisher.id} value={publisher.id}>{publisher.full_name}{publisher.group_id ? ` · move from ${groupNames.get(publisher.group_id) ?? "another group"}` : ""}</option>)}
                </select>
                <button type="submit" disabled={!publisherSelections[group.id] || Boolean(busyId)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold disabled:opacity-50 dark:border-slate-700">Add publisher</button>
              </form>}
            </section>
          );
        })}
        {groups.length === 0 && !loadError && <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700"><Users className="mx-auto text-slate-400" /><p className="mt-3 font-medium">No groups yet</p><p className="mt-1 text-sm text-slate-500">{canManage ? "Create a group to organize publishers and assign territories." : "Your elder has not created any groups yet."}</p></div>}
      </div>
    </div>
  );
}
