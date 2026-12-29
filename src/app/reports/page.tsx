import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, CalendarDays, Map as MapIcon, Users, UserRound, ClipboardList } from "lucide-react";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { followUpColorClasses, getFollowUpStatus } from "@/lib/follow-up-status";
import ReportActions from "./report-actions";
import ReportDatePicker from "./report-date-picker";

type Person = { id: string; contact_name: string; city: string | null; bible_study: boolean; interest_status: string | null; created_at: string; date_recorded: string | null; is_archived: boolean; assigned_publisher_id: string | null; territory_id: string | null };
type Visit = { id: string; contact_id: string; date_visited: string; created_by: string | null };
type Participant = { id: string; visit_id: string; publisher_id: string | null };
type Publisher = { id: string; full_name: string; is_active: boolean };
type Territory = { id: string; name: string; status: string; city_id: string | null };
type History = { id: string; territory_id: string; action: string; worked_at: string };
type City = { id: string; name: string };
type Search = { from?: string | string[]; to?: string | string[]; city?: string | string[] };

async function readRows<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await fetchPage(offset, offset + size - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}

function todayInManila() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function dayDifference(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

const cityKey = (value: string | null) => value?.trim().toLocaleLowerCase("en-US") || "__unknown";
const panel = "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6";
const input = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).single();
  if (profileError || !profile?.is_active) redirect("/login");

  const params = await searchParams;
  const today = todayInManila();
  const defaultFrom = addDays(today, -89);
  const supplied = params.from !== undefined || params.to !== undefined;
  const validRange = validDate(params.from) && validDate(params.to) && params.from <= params.to && params.to <= today && dayDifference(params.from, params.to) <= 365;
  const from = validRange ? params.from as string : defaultFrom;
  const to = validRange ? params.to as string : today;
  const days = dayDifference(from, to) + 1;
  const previousFrom = addDays(from, -days);
  const previousTo = addDays(from, -1);
  const selectedCity = typeof params.city === "string" ? params.city.toLocaleLowerCase("en-US") : "";

  let data: { people: Person[]; visits: Visit[]; participants: Participant[]; publishers: Publisher[]; territories: Territory[]; history: History[]; cities: City[] } | null = null;
  let loadError = false;
  try {
    const [people, visits, participants, publishers, territories, history, cities] = await Promise.all([
      readRows<Person>((a, b) => supabase.from("contacts").select("id, contact_name, city, bible_study, interest_status, created_at, date_recorded, is_archived, assigned_publisher_id, territory_id").order("id").range(a, b)),
      readRows<Visit>((a, b) => supabase.from("visits").select("id, contact_id, date_visited, created_by").order("id").range(a, b)),
      readRows<Participant>((a, b) => supabase.from("visit_participants").select("id, visit_id, publisher_id").order("id").range(a, b)),
      readRows<Publisher>((a, b) => supabase.from("profiles").select("id, full_name, is_active").neq("role", "circuit_overseer").order("id").range(a, b)),
      readRows<Territory>((a, b) => supabase.from("territories").select("id, name, status, city_id").order("id").range(a, b)),
      readRows<History>((a, b) => supabase.from("territory_history").select("id, territory_id, action, worked_at").gte("worked_at", from).lte("worked_at", to).order("id").range(a, b)),
      readRows<City>((a, b) => supabase.from("cities").select("id, name").order("id").range(a, b)),
    ]);
    data = { people, visits, participants, publishers, territories, history, cities };
  } catch (error) {
    console.error("Could not load reports", error);
    loadError = true;
  }

  const people = data?.people ?? [];
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const citiesById = new Map((data?.cities ?? []).map((city) => [city.id, city.name]));
  const cityOptions = new Map<string, string>();
  for (const city of data?.cities ?? []) cityOptions.set(cityKey(city.name), city.name);
  for (const person of people) cityOptions.set(cityKey(person.city), person.city?.trim() || "Unspecified");
  const cityMatches = (city: string | null) => !selectedCity || cityKey(city) === selectedCity;
  const matchingPeople = people.filter((person) => cityMatches(person.city));
  const activePeople = matchingPeople.filter((person) => !person.is_archived);
  const matchingVisits = (data?.visits ?? []).filter((visit) => !selectedCity || cityMatches(peopleById.get(visit.contact_id)?.city ?? null));
  const periodVisits = matchingVisits.filter((visit) => visit.date_visited >= from && visit.date_visited <= to);
  const previousVisits = matchingVisits.filter((visit) => visit.date_visited >= previousFrom && visit.date_visited <= previousTo);
  const visitedIds = new Set(periodVisits.map((visit) => visit.contact_id));
  const latest = new Map<string, string>();
  for (const visit of matchingVisits) {
    if (visit.date_visited <= today && (!latest.has(visit.contact_id) || visit.date_visited > latest.get(visit.contact_id)!)) latest.set(visit.contact_id, visit.date_visited);
  }
  const followUps = activePeople.map((person) => ({ ...person, lastVisited: latest.get(person.id) ?? null, status: getFollowUpStatus({ ...person, last_visited: latest.get(person.id) ?? null }) }))
    .filter((person) => person.status.isOverdue)
    .sort((a, b) => {
      const priority = { red: 0, orange: 1, yellow: 2, blue: 3, green: 4, gray: 5 };
      return priority[a.status.color] - priority[b.status.color] || (a.lastVisited ?? a.created_at).localeCompare(b.lastVisited ?? b.created_at);
    });
  const matchingTerritories = (data?.territories ?? []).filter((territory) => cityMatches(territory.city_id ? citiesById.get(territory.city_id) ?? null : null));
  const territoryIds = new Set(matchingTerritories.map((territory) => territory.id));
  const completed = new Set((data?.history ?? []).filter((row) => row.action === "completed" && territoryIds.has(row.territory_id)).map((row) => row.territory_id)).size;
  const worked = new Set((data?.history ?? []).filter((row) => ["worked", "completed"].includes(row.action) && territoryIds.has(row.territory_id)).map((row) => row.territory_id)).size;
  const visitIds = new Set(periodVisits.map((visit) => visit.id));
  const activity = new Map<string, Set<string>>();
  const addActivity = (publisherId: string | null, visitId: string) => {
    if (!publisherId || !visitIds.has(visitId)) return;
    const ids = activity.get(publisherId) ?? new Set<string>();
    ids.add(visitId);
    activity.set(publisherId, ids);
  };
  for (const visit of periodVisits) addActivity(visit.created_by, visit.id);
  for (const participant of data?.participants ?? []) addActivity(participant.publisher_id, participant.visit_id);
  const publisherRows = (data?.publishers ?? []).map((publisher) => ({
    ...publisher,
    visits: activity.get(publisher.id)?.size ?? 0,
    assigned: activePeople.filter((person) => person.assigned_publisher_id === publisher.id).length,
  })).filter((publisher) => publisher.is_active || publisher.visits > 0).sort((a, b) => b.visits - a.visits || a.full_name.localeCompare(b.full_name));
  const bucketByMonth = days > 62;
  const buckets: { key: string; label: string; count: number }[] = [];
  for (let date = from; date <= to; date = addDays(date, bucketByMonth ? 1 : 7)) {
    const key = bucketByMonth ? date.slice(0, 7) : String(Math.floor(dayDifference(from, date) / 7));
    if (!buckets.some((bucket) => bucket.key === key)) {
      const label = bucketByMonth
        ? new Intl.DateTimeFormat("en-PH", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`))
        : formatDate(date);
      buckets.push({ key, label, count: 0 });
    }
  }
  for (const visit of periodVisits) {
    const key = bucketByMonth ? visit.date_visited.slice(0, 7) : String(Math.floor(dayDifference(from, visit.date_visited) / 7));
    const bucket = buckets.find((item) => item.key === key);
    if (bucket) bucket.count++;
  }
  const maxBucket = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const bibleVisits = activePeople.filter((person) => person.bible_study && visitedIds.has(person.id)).length;
  const metrics = [
    { label: "Recorded visits", value: periodVisits.length, detail: `${previousVisits.length} in the previous ${days} days`, icon: ClipboardList },
    { label: "People visited", value: visitedIds.size, detail: "Distinct people in this period", icon: Users },
    { label: "Bible studies visited", value: bibleVisits, detail: "Active Bible studies reached", icon: Activity },
    { label: "Follow-ups due", value: followUps.length, detail: "Current priority, as of today", icon: CalendarDays },
  ];
  const statuses = ["available", "assigned", "completed"].map((status) => ({ status, count: matchingTerritories.filter((territory) => territory.status === status).length }));
  const csvRows = [
    ["Ministry report", `${from} to ${to}`], ["City", selectedCity ? cityOptions.get(selectedCity) ?? selectedCity : "All cities"],
    ["Metric", "Value"], ...metrics.map((metric) => [metric.label, String(metric.value)]),
    ["Previous period visits", String(previousVisits.length)], ["Territories worked", String(worked)], ["Territories completed", String(completed)],
    [], ["Visit trend", "Visits"], ...buckets.map((bucket) => [bucket.label, String(bucket.count)]),
    [], ["Publisher", "Visits recorded or joined", "People assigned"], ...publisherRows.map((row) => [row.full_name, String(row.visits), String(row.assigned)]),
    [], ["Territory status", "Count"], ...statuses.map((row) => [row.status, String(row.count)]),
  ];

  return <AppShell fullName={profile.full_name} role={profile.role} initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
    <div className="ministry-report mx-auto max-w-6xl space-y-6">
      <style>{`@media print {
        aside, nav, header.sticky { display: none !important; }
        main { padding: 0 !important; }
        .ministry-report { max-width: none !important; }
        .ministry-report section, .ministry-report article { break-inside: avoid; }
      }`}</style>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><h2 className="text-2xl font-bold tracking-tight">Ministry reports</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Review visits, follow-ups, publisher activity and territory progress.</p></div>
        {!loadError && <ReportActions rows={csvRows} filename={`ministry-report-${from}-to-${to}.csv`} />}
      </header>
      <section className={`${panel} print:hidden`}>
        <form action="/reports" method="get" className="flex flex-wrap items-end gap-3">
          <ReportDatePicker label="From" name="from" value={from} max={today} />
          <ReportDatePicker label="To" name="to" value={to} max={today} />
          <label className="grid gap-1 text-sm font-medium">City<select name="city" defaultValue={selectedCity} className={input}><option value="">All cities</option>{Array.from(cityOptions.entries()).sort((a, b) => a[1].localeCompare(b[1])).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <button className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white">Apply filters</button>
          <Link href="/reports" className="px-2 py-2 text-sm text-slate-500 underline dark:text-slate-400">Reset</Link>
        </form>
        {supplied && !validRange && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">Choose a valid range ending today or earlier, up to 366 days. Showing the last 90 days.</p>}
      </section>
      {loadError ? <p role="alert" className={panel}>Reports could not be loaded. Refresh the page to try again.</p> : <>
        <p className="text-sm text-slate-500 dark:text-slate-400">{formatDate(from)} – {formatDate(to)} · {selectedCity ? cityOptions.get(selectedCity) ?? selectedCity : "All cities"}</p>
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(({ label, value, detail, icon: Icon }) => <article key={label} className={panel}><Icon size={20} className="text-accent" /><p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{label}</p><p className="text-3xl font-bold">{value.toLocaleString()}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p></article>)}
        </section>
        <section className={panel}>
          <h3 className="font-semibold">Visit trend</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{bucketByMonth ? "Monthly totals" : "Totals in seven-day periods"}</p>
          <div className="mt-4 space-y-3">{buckets.map((bucket) => <div key={bucket.key} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 text-sm"><span className="text-xs text-slate-500 dark:text-slate-400">{bucket.label}</span><div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-accent" style={{ width: `${bucket.count / maxBucket * 100}%` }} /></div><span className="text-right font-medium">{bucket.count}</span></div>)}</div>
        </section>
        <section className="grid items-start gap-5 lg:grid-cols-2">
          <div className={panel}><h3 className="font-semibold">Follow-up priorities</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Current overdue People, regardless of the date range. Showing up to 12.</p>
            {followUps.length === 0 ? <p className="mt-4 text-sm text-slate-500">No follow-ups due.</p> : <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">{followUps.slice(0, 12).map((person) => <Link key={person.id} href={`/contacts/${person.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-accent"><div><p className="text-sm font-medium">{person.contact_name}</p><p className="text-xs text-slate-500">Last visit {person.lastVisited ? formatDate(person.lastVisited) : "not recorded"}</p></div><span className={`rounded-full px-2 py-1 text-xs ${followUpColorClasses[person.status.color]}`}>{person.status.label}</span></Link>)}</div>}
          </div>
          <div className={panel}><div className="flex items-center gap-2"><MapIcon size={19} className="text-accent" /><h3 className="font-semibold">Territory progress</h3></div><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Current status and activity in the selected period.</p>
            <div className="mt-4 grid grid-cols-3 gap-2">{statuses.map((status) => <div key={status.status} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-xl font-bold">{status.count}</p><p className="text-xs capitalize text-slate-500 dark:text-slate-400">{status.status}</p></div>)}</div>
            <p className="mt-4 text-sm">{worked} territories worked · {completed} completed</p>
          </div>
        </section>
        <section className={panel}><div className="flex items-center gap-2"><UserRound size={19} className="text-accent" /><h3 className="font-semibold">Publisher activity</h3></div><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Visits recorded or joined in this period. A visit can count for multiple publishers.</p>
          <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-700"><tr><th className="py-2">Publisher</th><th className="py-2 text-right">Visits</th><th className="py-2 text-right">People assigned</th></tr></thead><tbody>{publisherRows.map((row) => <tr key={row.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800"><td className="py-3"><Link href={`/publishers/${row.id}`} className="font-medium hover:text-accent">{row.full_name}</Link></td><td className="py-3 text-right">{row.visits}</td><td className="py-3 text-right">{row.assigned}</td></tr>)}</tbody></table></div>
          {publisherRows.length === 0 && <p className="mt-3 text-sm text-slate-500">No publishers to display.</p>}
        </section>
      </>}
    </div>
  </AppShell>;
}
