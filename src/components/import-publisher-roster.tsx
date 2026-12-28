"use client";

import { useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import { ACCOUNT_ROLES, accountRoleLabels, type AccountRole } from "@/lib/account-roles";

type Entry = { name: string; group: string; first: string; last: string; existing: boolean; groupId: string | null; email?: string; role: AccountRole | null };
const button = "rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700 disabled:opacity-50";
const input = "min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950";

export default function ImportPublisherRoster() {
  const source = "template";
  const [file, setFile] = useState<File | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [credentials, setCredentials] = useState<{ name: string; login: string; pin: string }[]>([]);

  async function send(action: "preview" | "create", entry?: Entry) {
    if (!file) throw new Error("Select the original workbook.");
    const form = new FormData();
    form.set("file", file); form.set("action", action); form.set("source", source);
    if (entry) {
      form.set("name", entry.name); form.set("first", entry.first); form.set("last", entry.last); form.set("email", entry.email ?? "");
      form.set("role", entry.role ?? "");
    }
    const response = await fetch("/api/data-migration/publisher-roster", { method: "POST", body: form });
    const result = await response.json() as { entries?: Entry[]; error?: string; skipped?: boolean; login_name?: string; pin?: string };
    if (!response.ok) throw new Error(result.error ?? "Publisher import failed.");
    return result;
  }
  async function preview() {
    setBusy(true); setMessage(""); setErrors([]); setEntries([]);
    try { setEntries((await send("preview")).entries ?? []); }
    catch (error) { setErrors([error instanceof Error ? error.message : "Preview failed."]); }
    finally { setBusy(false); }
  }
  function edit(index: number, field: "first" | "last" | "email", value: string) {
    setEntries((items) => items.map((item, i) => i === index ? { ...item, [field]: value } : item));
  }
  async function create() {
    setConfirm(false); setBusy(true); setErrors([]); setMessage(""); setCredentials([]);
    let created = 0, skipped = entries.filter((entry) => entry.existing).length;
    const failures: string[] = [];
    for (const entry of entries.filter((item) => !item.existing)) {
      try {
        const result = await send("create", entry);
        if (result.skipped) skipped++; else created++;
        if (result.login_name && result.pin) setCredentials((items) => [...items, { name: entry.name, login: result.login_name!, pin: result.pin! }]);
        setEntries((items) => items.map((item) => item.name === entry.name ? { ...item, existing: true } : item));
      } catch (error) { failures.push(`${entry.name}: ${error instanceof Error ? error.message : "Failed"}`); }
      setMessage(`${created} created · ${skipped} already existed · ${failures.length} failed`);
    }
    setErrors(failures); setBusy(false);
  }
  const missing = entries.filter((entry) => !entry.existing).length;
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <h2 className="font-semibold">Import Publisher Accounts</h2>
    <p className="text-sm text-slate-500">Load a Publishers sheet, then import missing accounts. Existing publishers are automatically skipped and their roles stay unchanged.</p>
    <input key={source} type="file" accept=".xlsx" disabled={busy} onChange={(e) => {
      setFile(e.target.files?.[0] ?? null); setEntries([]); setMessage(""); setErrors([]);
    }} className="block w-full text-sm" />
    <button disabled={!file || busy} onClick={() => void preview()} className={button}>Load Publishers</button>
    {!!entries.length && <>
      <p className="text-sm">{entries.length} in workbook · {missing} missing · {entries.length - missing} existing (skipped)</p>
      <p className="text-xs text-slate-500">New accounts receive random PINs. You can adjust the name split or add an email if a first name is already used for login. Unmatched groups will be left unassigned.</p>
      <div className="max-h-96 space-y-2 overflow-y-auto">
        {entries.map((entry, index) => !entry.existing && <div key={entry.name} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <p className="text-sm font-medium">{entry.name} · {entry.existing ? "Existing" : entry.group || "No Group"}</p>
          {!entry.existing && <>
            {entry.group && !entry.groupId && <p className="text-xs text-amber-600">Group not found. Account will be unassigned.</p>}
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="text-xs">First Name<input disabled={busy} className={`${input} mt-1 block w-full`} value={entry.first} onChange={(e) => edit(index, "first", e.target.value)} /></label>
              <label className="text-xs">Last Name<input disabled={busy} className={`${input} mt-1 block w-full`} value={entry.last} onChange={(e) => edit(index, "last", e.target.value)} /></label>
              <label className="text-xs sm:col-span-2">Email For Login (Optional)<input type="email" disabled={busy} className={`${input} mt-1 block w-full`} value={entry.email ?? ""} onChange={(e) => edit(index, "email", e.target.value)} /></label>
              <label className="text-xs sm:col-span-2">Account Type
                <select className={`${input} mt-1 block w-full`} disabled={busy} value={entry.role ?? ""} onChange={(e) => {
                  setEntries((items) => items.map((item, i) => i === index ? { ...item, role: (e.target.value || null) as AccountRole | null } : item));
                }}>
                  <option value="">Choose Account Type</option>
                  {ACCOUNT_ROLES.map((role) => <option key={role} value={role}>{accountRoleLabels[role]}</option>)}
                </select>
              </label>
            </div>
          </>}
        </div>)}
      </div>
      <button disabled={busy || !missing || entries.some((entry) => !entry.existing && (!entry.role || (entry.role === "circuit_overseer" && !!entry.group)))} onClick={() => setConfirm(true)} className={button}>Import {missing} Missing Publishers</button>
    </>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {!!credentials.length && <div className="space-y-2 rounded-xl border border-emerald-500 p-3 text-sm">
      <p className="font-semibold">New Account Sign-In Details</p>
      <p>Copy these PINs securely before leaving this page.</p>
      {credentials.map((item) => <p key={item.login}>{item.name} · {item.login} · PIN {item.pin}</p>)}
      <button type="button" className={button} onClick={() => setCredentials([])}>Hide Sign-In Details</button>
    </div>}
    {!!errors.length && <ul role="alert" className="max-h-48 list-disc overflow-y-auto pl-5 text-sm text-red-600">{errors.map((error, i) => <li key={i}>{error}</li>)}</ul>}
    {confirm && <ConfirmDialog title="Import Missing Publishers?" description="Create missing publisher accounts with random PINs. Existing accounts will be skipped."
      confirmLabel="Import Publishers" onCancel={() => setConfirm(false)} onConfirm={() => void create()} />}
  </section>;
}
