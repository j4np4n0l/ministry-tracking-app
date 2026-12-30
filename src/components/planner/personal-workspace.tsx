"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Lock, Plus, Trash2, Pencil, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { directoryRevision, readPageSnapshot, writePageSnapshot } from "@/lib/people-device-cache";
import CalendarDateInput, { localDateInput } from "@/components/calendar-date-input";
import ConfirmDialog from "@/components/confirm-dialog";

type Entry = {
  id: string; person_id: string | null; kind: "note" | "reminder"; title: string; body: string;
  entry_date: string | null; reminder_at: string | null; completed_at: string | null;
  contacts: { contact_name: string } | null;
};
type Person = { id: string; contact_name: string };
type Activity = { id: string; date: string; label: string; href: string; kind: "visit" | "person" };
type Kind = "note" | "reminder";
const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950";
const panel = "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900";

function dateString(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseDay(day: string) { return new Date(`${day}T12:00:00`); }
function pretty(day: string) { return parseDay(day).toLocaleDateString(undefined, { dateStyle: "medium" }); }
function localTime(value: string | null) {
  if (!value) return "09:00";
  const d = new Date(value);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function EntryEditor({ ownerId, entry, kind: initialKind, person, defaultDate, onClose, onSaved }: {
  ownerId: string; entry: Entry | null; kind: Kind; person?: Person; defaultDate: string;
  onClose: () => void; onSaved: () => void;
}) {
  const client = useMemo(() => createClient(), []);
  const [kind, setKind] = useState<Kind>(entry?.kind ?? initialKind);
  const [title, setTitle] = useState(entry?.title ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [day, setDay] = useState(entry?.entry_date ?? (initialKind === "reminder" ? defaultDate : ""));
  const [time, setTime] = useState(localTime(entry?.reminder_at ?? null));
  const [selected, setSelected] = useState<Person | null>(person ?? (entry?.person_id ? { id: entry.person_id, contact_name: entry.contacts?.contact_name ?? "Person" } : null));
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<Person[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      if (search.trim().length < 2 || person) { if (active) setMatches([]); return; }
      const { data, error } = await client.from("contacts").select("id, contact_name")
        .eq("is_archived", false).ilike("contact_name", `%${search.trim().replace(/[%_\\]/g, (char) => String.fromCharCode(92) + char)}%`).order("contact_name").limit(20);
      if (active) { setMatches(error ? [] : (data ?? [])); }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search, client, person]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || (kind === "reminder" && (!day || !time))) return;
    setBusy(true); setError("");
    const reminderAt = kind === "reminder" ? new Date(`${day}T${time}:00`).toISOString() : null;
    const values = { kind, title: title.trim(), body: body.trim(), person_id: selected?.id ?? null,
      entry_date: day || null, reminder_at: reminderAt, updated_at: new Date().toISOString(),
      ...(entry && entry.reminder_at === reminderAt ? {} : { notified_at: null }) };
    const result = entry
      ? await client.from("personal_entries").update(values).eq("id", entry.id).eq("owner_id", ownerId)
      : await client.from("personal_entries").insert({ ...values, owner_id: ownerId });
    setBusy(false);
    if (result.error) { setError(result.error.message); return; }
    if (kind === "reminder") {
      await client.rpc("sync_personal_reminders");
      window.dispatchEvent(new Event("personal-reminder-updated"));
    }
    onSaved(); onClose();
  }
  return <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label="Personal entry" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
      <h2 className="text-lg font-bold">{entry ? "Edit" : "Add"} Personal {kind === "note" ? "Note" : "Reminder"}</h2>
      <p className="mt-1 text-xs text-slate-500">Only you can see this entry.</p>
      <form onSubmit={(e) => void save(e)} className="mt-4 space-y-3">
        {!entry && !person && <label className="block text-sm font-medium">Type<select className={field} value={kind} onChange={(e) => setKind(e.target.value as Kind)}><option value="note">Note</option><option value="reminder">Reminder</option></select></label>}
        <label className="block text-sm font-medium">Title<input required maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} className={field} /></label>
        <label className="block text-sm font-medium">Details<textarea maxLength={20000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} className={field} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="text-sm font-medium">{kind === "reminder" ? "Reminder Date" : "Date (Optional)"}<div className="mt-1"><CalendarDateInput label="Entry Date" value={day} onChange={setDay} required={kind === "reminder"} /></div></div>
          {kind === "reminder" && <label className="block text-sm font-medium">Time<input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={field} /></label>}
        </div>
        <div className="text-sm font-medium">Linked Person
          {selected ? <div className="mt-1 flex items-center justify-between rounded-xl border border-slate-200 p-2 dark:border-slate-700"><span>{selected.contact_name}</span>{!person && <button type="button" onClick={() => setSelected(null)} className="text-xs text-accent">Remove</button>}</div>
          : !person && <><input placeholder="Search People (2+ letters)" value={search} onChange={(e) => setSearch(e.target.value)} className={field} />
            {!!matches.length && <ul className="mt-1 max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700">{matches.map((p) => <li key={p.id}><button type="button" onClick={() => { setSelected(p); setSearch(""); setMatches([]); }} className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800">{p.contact_name}</button></li>)}</ul>}</>}
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl border px-3 py-2 text-sm dark:border-slate-700">Cancel</button><button disabled={busy} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button></div>
      </form>
    </section>
  </div>;
}

export default function PersonalWorkspace({ ownerId, person }: { ownerId: string; person?: Person }) {
  const client = useMemo(() => createClient(), []);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selectedDay, setSelectedDay] = useState(localDateInput);
  const [editor, setEditor] = useState<{ kind: Kind; entry: Entry | null } | null>(null);
  const [deleteEntry, setDeleteEntry] = useState<Entry | null>(null);
  const [filter, setFilter] = useState<"all" | Kind>("all");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const reload = useCallback(async () => {
    const revision = directoryRevision();
    const all: Entry[] = [];
    for (let offset = 0; ; offset += 1000) {
      let q = client.from("personal_entries").select("id, person_id, kind, title, body, entry_date, reminder_at, completed_at, contacts(contact_name)")
        .eq("owner_id", ownerId).order("created_at", { ascending: false }).order("id").range(offset, offset + 999);
      if (person) q = q.eq("person_id", person.id);
      const { data, error } = await q;
      if (error) { setError("Could not load private entries. Apply the planner database update."); setLoading(false); return; }
      all.push(...((data ?? []) as unknown as Entry[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    setEntries(all);
    void writePageSnapshot("personal-entries", `${ownerId}:${person?.id ?? "all"}`, all, revision);
    setLoading(false);
  }, [client, ownerId, person]);
  useEffect(() => {
    let active = true;
    void (async () => {
      const cached = await readPageSnapshot<Entry[]>("personal-entries", `${ownerId}:${person?.id ?? "all"}`);
      if (!active) return;
      if (cached) { setEntries(cached.data); setLoading(false); }
      if (!cached || Date.now() - cached.savedAt > 60000) await reload();
    })();
    return () => { active = false; };
  }, [reload, ownerId, person]);
  useEffect(() => {
    if (person) return;
    let active = true;
    const start = dateString(month), end = dateString(new Date(month.getFullYear(), month.getMonth() + 1, 1));
    async function loadActivities() {
      const revision = directoryRevision();
      const cacheKey = `${ownerId}:${start}`;
      const cached = await readPageSnapshot<Activity[]>("planner-calendar", cacheKey);
      if (!active) return;
      if (cached) setActivities(cached.data);
      if (cached && Date.now() - cached.savedAt <= 60000) return;
      const result: Activity[] = [];
      for (let offset = 0; ; offset += 1000) {
        const [visits, people] = await Promise.all([
          client.from("visits").select("id, contact_id, date_visited, contacts(contact_name)").gte("date_visited", start).lt("date_visited", end).order("id").range(offset, offset + 999),
          client.from("contacts").select("id, contact_name, date_recorded").eq("is_archived", false).gte("date_recorded", start).lt("date_recorded", end).order("id").range(offset, offset + 999),
        ]);
        if (!active) return;
        if (visits.error || people.error) { setError("Could not load calendar activity."); return; }
        for (const v of visits.data ?? []) {
          const relation = v.contacts as unknown as { contact_name: string } | null;
          result.push({ id: v.id, date: v.date_visited, label: `Visit · ${relation?.contact_name ?? "Person"}`, href: `/contacts/${v.contact_id}`, kind: "visit" });
        }
        for (const p of people.data ?? []) result.push({ id: p.id, date: p.date_recorded, label: `Person added · ${p.contact_name}`, href: `/contacts/${p.id}`, kind: "person" });
        if ((visits.data?.length ?? 0) < 1000 && (people.data?.length ?? 0) < 1000) break;
      }
      if (active) { setActivities(result); void writePageSnapshot("planner-calendar", cacheKey, result, revision); }
    }
    void loadActivities();
    return () => { active = false; };
  }, [client, month, person, ownerId]);

  async function remove(entry: Entry) {
    setDeleteEntry(null);
    const { error } = await client.from("personal_entries").delete().eq("id", entry.id).eq("owner_id", ownerId);
    if (error) setError(error.message); else { setError(""); void reload(); }
  }
  async function complete(entry: Entry) {
    const { error } = await client.from("personal_entries").update({ completed_at: entry.completed_at ? null : new Date().toISOString() }).eq("id", entry.id).eq("owner_id", ownerId);
    if (error) setError(error.message); else { setError(""); void reload(); }
  }
  function changeMonth(delta: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    setMonth(next); setSelectedDay(dateString(next));
  }
  const days = Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i - month.getDay() + 1));
  const dayEntries = entries.filter((e) => e.entry_date === selectedDay);
  const dayActivities = activities.filter((a) => a.date === selectedDay);
  const visible = entries.filter((e) => filter === "all" || e.kind === filter);
  const overdue = entries.filter((e) => e.kind === "reminder" && !e.completed_at && e.reminder_at && new Date(e.reminder_at).getTime() <= now);

  return <div className="mx-auto max-w-6xl space-y-5">
    {!person && <header><h2 className="text-2xl font-bold tracking-tight">Personal Planner</h2><p className="mt-1 text-sm text-slate-500">Your calendar, private notes and reminders.</p></header>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
    {!person && <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="flex items-center gap-2 font-semibold"><CalendarDays size={18} className="text-accent" /> Activity Calendar</h3>
        <div className="flex items-center gap-2"><button type="button" aria-label="Previous Month" onClick={() => changeMonth(-1)} className="rounded-lg border p-2 dark:border-slate-700"><ChevronLeft size={16} /></button><span className="min-w-32 text-center text-sm font-semibold">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span><button type="button" aria-label="Next Month" onClick={() => changeMonth(1)} className="rounded-lg border p-2 dark:border-slate-700"><ChevronRight size={16} /></button></div>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((d) => <div key={d} className="py-1 text-center text-xs text-slate-500">{d}</div>)}
        {days.map((d) => {
          const key = dateString(d), count = activities.filter((a) => a.date === key).length + entries.filter((e) => e.entry_date === key).length;
          return <button key={key} type="button" onClick={() => { setSelectedDay(key); if (d.getMonth() !== month.getMonth()) setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }} aria-pressed={selectedDay === key}
            className={`min-h-12 rounded-lg border p-1 text-sm sm:min-h-16 ${selectedDay === key ? "border-accent bg-accent-soft text-accent" : "border-slate-100 dark:border-slate-800"} ${d.getMonth() !== month.getMonth() ? "opacity-40" : ""}`}>
            {d.getDate()}{count > 0 && <span className="mx-auto mt-1 block w-fit rounded-full bg-accent px-1.5 text-[10px] text-white">{count}</span>}
          </button>;
        })}
      </div>
      <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800"><h4 className="text-sm font-semibold">{pretty(selectedDay)}</h4>
        <ul className="mt-2 space-y-2 text-sm">
          {dayActivities.map((a) => <li key={`${a.kind}-${a.id}`}><Link className="text-accent hover:underline" href={a.href}>{a.label}</Link></li>)}
          {dayEntries.map((e) => <li key={e.id} className="text-slate-600 dark:text-slate-300">Private {e.kind === "note" ? "Note" : "Reminder"} · {e.title}</li>)}
          {!dayActivities.length && !dayEntries.length && <li className="text-slate-500">No activity for this date.</li>}
        </ul>
      </div>
    </section>}
    {!person && overdue.length > 0 && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">{overdue.length} due or overdue personal reminder{overdue.length === 1 ? "" : "s"}.</p>}
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="flex items-center gap-2 font-semibold"><Lock size={17} className="text-accent" /> {person ? "My Private Notes and Reminders" : "Private Notes and Reminders"}</h3><p className="mt-1 text-xs text-slate-500">Only visible to you.</p></div>
        <div className="flex flex-wrap gap-2">{(["note","reminder"] as Kind[]).map((kind) => <button key={kind} type="button" onClick={() => setEditor({ kind, entry: null })} className="inline-flex items-center gap-1 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white"><Plus size={15} /> {kind === "note" ? "Note" : "Reminder"}</button>)}</div>
      </div>
      {!person && <div className="mt-4 flex gap-2">{(["all","note","reminder"] as const).map((f) => <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${filter === f ? "bg-accent text-white" : "border dark:border-slate-700"}`}>{f === "all" ? "All" : f === "note" ? "Notes" : "Reminders"}</button>)}</div>}
      <div className="mt-4 space-y-3">{loading ? <p className="text-sm text-slate-500">Loading…</p> : !visible.length ? <p className="text-sm text-slate-500">No private entries yet.</p> : visible.map((e) => <article key={e.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className={`font-semibold ${e.completed_at ? "line-through text-slate-500" : ""}`}>{e.title}</p>
          <p className="mt-1 text-xs text-slate-500">{e.kind === "note" ? "Note" : e.completed_at ? "Completed Reminder" : "Reminder"}{e.entry_date ? ` · ${pretty(e.entry_date)}` : ""}{e.reminder_at ? ` · ${localTime(e.reminder_at)}` : ""}</p>
          {e.person_id && <Link href={`/contacts/${e.person_id}`} className="text-xs text-accent hover:underline">{e.contacts?.contact_name ?? "Linked Person"}</Link>}
          {e.body && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{e.body}</p>}</div>
          <div className="flex gap-1">{e.kind === "reminder" && <button type="button" aria-label={e.completed_at ? "Reopen Reminder" : "Complete Reminder"} onClick={() => void complete(e)} className="rounded-lg border p-2 dark:border-slate-700"><Check size={15} /></button>}
            <button type="button" aria-label="Edit Entry" onClick={() => setEditor({ kind: e.kind, entry: e })} className="rounded-lg border p-2 dark:border-slate-700"><Pencil size={15} /></button>
            <button type="button" aria-label="Delete Entry" onClick={() => setDeleteEntry(e)} className="rounded-lg border p-2 text-red-600 dark:border-slate-700"><Trash2 size={15} /></button>
          </div>
        </div>
      </article>)}</div>
    </section>
    {deleteEntry && <ConfirmDialog title="Delete Personal Entry?" description={`Your private ${deleteEntry.kind} “${deleteEntry.title}” will be permanently deleted.`} confirmLabel="Delete Entry" onCancel={() => setDeleteEntry(null)} onConfirm={() => void remove(deleteEntry)} />}
    {editor && <EntryEditor ownerId={ownerId} entry={editor.entry} kind={editor.kind} person={person} defaultDate={selectedDay} onClose={() => setEditor(null)} onSaved={() => { setError(""); void reload(); }} />}
  </div>;
}
