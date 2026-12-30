"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import Link from "next/link";
import ProfileAvatar from "@/components/profile-avatar";
import LoginNameField from "@/components/login-name-field";
import { ACCOUNT_ROLES, type AccountRole } from "@/lib/account-roles";
import { roleLabel } from "@/lib/role-label";
import { Pagination, usePagination } from "@/components/pagination";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { CalendarDays, Plus, Search, Users, UsersRound, X } from "lucide-react";

export type PublisherSummary = {
  id: string;
  full_name: string;
  photo_path: string | null;
  role: string;
  group_name: string | null;
  assigned_people: number;
  visits_last_30_days: number;
};

type Props = {
  publishers: PublisherSummary[];
  groups: { id: string; name: string }[];
  canManageGroups: boolean;
  canCreateAdmin: boolean;
};

type CreatedCredentials = { full_name: string; login_name: string; pin: string };

export default function PublishersDirectory({ publishers, groups, canManageGroups, canCreateAdmin }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [newFirstName, setNewFirstName] = useState("");
  const [newLastName, setNewLastName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newLogin, setNewLogin] = useState("");
  const [newGroupId, setNewGroupId] = useState("");
  const [newRole, setNewRole] = useState<AccountRole>("publisher");
  const [createdCredentials, setCreatedCredentials] = useState<CreatedCredentials | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [notice, setNotice] = useState("");

  const filteredPublishers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return publishers.filter((publisher) => {
      if (publisher.role === "circuit_overseer") return false;
      const matchesSearch = !query || publisher.full_name.toLocaleLowerCase().includes(query);
      const matchesGroup = groupFilter === "all"
        || (groupFilter === "ungrouped" ? !publisher.group_name : publisher.group_name === groupFilter);
      return matchesSearch && matchesGroup;
    });
  }, [publishers, search, groupFilter]);
  const pagination = usePagination(filteredPublishers, 20, JSON.stringify([search, groupFilter]));

  const visiblePublishers = publishers.filter((p) => p.role !== "circuit_overseer");
  const groupedPublishers = visiblePublishers.filter((publisher) => publisher.group_name).length;
  const totalAssignedPeople = visiblePublishers.reduce((sum, publisher) => sum + publisher.assigned_people, 0);
  const recentVisits = visiblePublishers.reduce((sum, publisher) => sum + publisher.visits_last_30_days, 0);

  async function createPublisher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setCreateError("");
    const response = await fetch("/api/publishers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ first_name: newFirstName, last_name: newLastName, email: newEmail, login_name: newLogin, group_id: newGroupId || null, role: newRole }),
    });
    const result = await response.json().catch(() => ({})) as { error?: string; pending?: boolean; login_name?: string; pin?: string; publisher?: { full_name: string } };
    if (!response.ok) {
      setCreateError(result.error ?? "Unable to create this publisher.");
      setCreating(false);
      return;
    }

    if (result.pending) {
      setShowCreate(false);
      setNotice("Account creation submitted for another elder’s approval.");
    } else if (result.pin) {
      setCreatedCredentials({ full_name: result.publisher?.full_name ?? `${newFirstName.trim()} ${newLastName.trim()}`, login_name: result.login_name ?? "", pin: result.pin });
      setNotice("");
    } else {
      setShowCreate(false);
      setNotice("Account created. The super admin can share the PIN securely.");
    }
    setNewFirstName("");
    setNewLastName("");
    setNewEmail("");
    setNewLogin("");
    setNewGroupId("");
    setNewRole("publisher");
    setCreating(false);
    invalidatePeopleCache();
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Publishers</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">A quick view of publisher groups, assigned People, and recent ministry activity.</p>
        </div>
        {canManageGroups && <div className="flex flex-wrap gap-2 self-start"><Link href="/groups" className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><UsersRound size={17} /> Manage groups</Link><button type="button" onClick={() => { setCreateError(""); setShowCreate(true); }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"><Plus size={17} /> Add publisher</button></div>}
      </header>

      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">{notice}</p>}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">Publishers</p>
          <p className="mt-1 text-2xl font-bold">{visiblePublishers.length.toLocaleString()}</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">In a group</p>
          <p className="mt-1 text-2xl font-bold">{groupedPublishers.toLocaleString()}</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">People assigned</p>
          <p className="mt-1 text-2xl font-bold">{totalAssignedPeople.toLocaleString()}</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-500 dark:text-slate-400">Visits in the last 30 days</p>
          <p className="mt-1 text-2xl font-bold">{recentVisits.toLocaleString()}</p>
        </article>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Search publishers</span>
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search publishers" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900" />
          </label>
          <label>
            <span className="sr-only">Filter publishers by group</span>
            <select value={groupFilter} onChange={(event) => setGroupFilter(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900 sm:min-w-52">
              <option value="all">All groups</option>
              <option value="ungrouped">Not in a group</option>
              {groups.map((group) => <option key={group.id} value={group.name}>{group.name}</option>)}
            </select>
          </label>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {pagination.items.map((publisher) => (
            <Link key={publisher.id} href={`/publishers/${publisher.id}`} aria-label={`View information for ${publisher.full_name}`} className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-accent/50 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:border-slate-800 dark:bg-slate-900 sm:p-5">
              <header className="flex items-start gap-3">
                <ProfileAvatar id={publisher.id} path={publisher.photo_path} name={publisher.full_name} className="h-11 w-11 text-sm" />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-semibold">{publisher.full_name}</h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{publisher.group_name ?? "Not in a group"}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${publisher.role === "admin" ? "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"}`}>{roleLabel(publisher.role)}</span>
              </header>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Assigned People</p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold"><Users size={15} className="text-accent" />{publisher.assigned_people}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Visits · last 30 days</p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold"><CalendarDays size={15} className="text-accent" />{publisher.visits_last_30_days}</p>
                </div>
              </div>
            </Link>
          ))}
          {filteredPublishers.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700 lg:col-span-2">{publishers.length ? "No publishers match these filters." : "No active publishers found."}</div>}
        </div>
        <Pagination {...pagination} />
      </section>

      {canManageGroups && publishers.some((p) => p.role === "circuit_overseer") && <section className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800"><h3 className="font-semibold">Circuit Overseer accounts</h3><p className="mt-1 text-sm text-slate-500">Account management for elders. These accounts do not appear in publisher selections.</p><div className="mt-3 flex flex-wrap gap-3">{publishers.filter((p) => p.role === "circuit_overseer").map((p) => <Link key={p.id} href={`/publishers/${p.id}`} className="text-sm font-medium text-accent hover:underline">{p.full_name}</Link>)}</div></section>}
      {showCreate && <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !creating) { setShowCreate(false); setCreatedCredentials(null); } }}>
        <section role="dialog" aria-modal="true" aria-labelledby="create-publisher-title" className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:p-6">
          <header className="flex items-start justify-between gap-3"><div><h3 id="create-publisher-title" className="text-lg font-bold">{createdCredentials ? "Account created" : "Add publisher"}</h3><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{createdCredentials ? "Share these sign-in details securely. The PIN is shown only here." : "A four-digit PIN will be generated for sign-in."}</p></div><button type="button" disabled={creating} onClick={() => { setShowCreate(false); setCreatedCredentials(null); }} aria-label="Close add publisher" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"><X size={18} /></button></header>
          {createdCredentials ? <div className="space-y-4"><div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950"><p className="font-semibold">{createdCredentials.full_name}</p><p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Login name</p><p className="font-mono text-base">{createdCredentials.login_name}</p><p className="mt-3 text-xs text-slate-500 dark:text-slate-400">PIN</p><p className="font-mono text-2xl font-bold tracking-[0.25em]">{createdCredentials.pin}</p></div><button type="button" onClick={() => { void navigator.clipboard?.writeText(`Login name: ${createdCredentials.login_name}\nPIN: ${createdCredentials.pin}`); }} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium dark:border-slate-700">Copy sign-in details</button><div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800"><button type="button" onClick={() => { setShowCreate(false); setCreatedCredentials(null); }} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white">Done</button></div></div> : <form onSubmit={(event) => void createPublisher(event)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium">First name<input autoFocus required maxLength={80} value={newFirstName} onChange={(event) => setNewFirstName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" /></label><label className="block text-sm font-medium">Last name<input required maxLength={80} value={newLastName} onChange={(event) => setNewLastName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" /></label></div>
            <label className="block text-sm font-medium">Email address (optional)<input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} placeholder="publisher@example.com" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" /><span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">Optional contact email. It can also be used as the login name.</span></label>
            <LoginNameField first={newFirstName} last={newLastName} email={newEmail} value={newLogin} onChange={setNewLogin} />
            {<label className="block text-sm font-medium">Account type<select value={newRole} onChange={(event) => { const role = event.target.value as AccountRole; setNewRole(role); if (role === "circuit_overseer") setNewGroupId(""); }} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950">{ACCOUNT_ROLES.filter((role) => role !== "admin" || canCreateAdmin).map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</select></label>}
            {newRole !== "circuit_overseer" && <label className="block text-sm font-medium">Group<select value={newGroupId} onChange={(event) => setNewGroupId(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950"><option value="">No group yet</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>}
            {createError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{createError}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800"><button type="button" disabled={creating} onClick={() => setShowCreate(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium disabled:opacity-50 dark:border-slate-700">Cancel</button><button type="submit" disabled={creating} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{creating ? "Creating account..." : "Create account"}</button></div>
          </form>}
        </section>
      </div>}
    </div>
  );
}
