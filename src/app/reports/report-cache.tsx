"use client";
import Link from "next/link";
import { Pagination, usePagination } from "@/components/pagination";
import { Activity, CalendarDays, Map as MapIcon, Users, UserRound, ClipboardList } from "lucide-react";
import { followUpColorClasses } from "@/lib/follow-up-status";
import { useSavedPage } from "@/lib/use-saved-page";
import { loadReportData } from "./report-data-action";
import ReportActions from "./report-actions";
import ReportDatePicker from "./report-date-picker";
type Search = { from?: string; to?: string; city?: string };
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

const panel = "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6";
const input = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";


export default function ReportCache({ userId, role, params }: { userId: string; role: string; params: Search }) {
  const today = todayInManila();
  const defaultFrom = addDays(today, -89);
  const supplied = params.from !== undefined || params.to !== undefined;
  const validRange = validDate(params.from) && validDate(params.to) && params.from <= params.to && params.to <= today && dayDifference(params.from, params.to) <= 365;
  const from = validRange ? params.from as string : defaultFrom;
  const to = validRange ? params.to as string : today;
  const days = dayDifference(from, to) + 1;
  const selectedCity = typeof params.city === "string" ? params.city.toLocaleLowerCase("en-US") : "";

  const { data, error, syncing, refresh } = useSavedPage("report-summary-v1", `${userId}:${role}:${from}:${to}:${selectedCity}`, () => loadReportData(userId, from, to, selectedCity));
  const loadError = Boolean(error && !data);
  const cityOptions = new Map((data?.cities ?? []).map(city => [city.key, city.name]));
  const followUps = data?.followups ?? [];
  const publisherRows = data?.publishers ?? [];
  const publisherPage = usePagination(publisherRows, 10, `${from}:${to}:${selectedCity}`);
  const worked = data?.worked ?? 0;
  const completed = data?.completed ?? 0;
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
  for (const visit of data?.trend ?? []) {
    const key = bucketByMonth ? visit.day.slice(0, 7) : String(Math.floor(dayDifference(from, visit.day) / 7));
    const bucket = buckets.find((item) => item.key === key);
    if (bucket) bucket.count += visit.total;
  }
  const maxBucket = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const metrics = [
    { label: "Recorded visits", value: data?.visits ?? 0, detail: `${data?.previous ?? 0} in the previous ${days} days`, icon: ClipboardList },
    { label: "People visited", value: data?.peopleVisited ?? 0, detail: "Distinct people in this period", icon: Users },
    { label: "Bible studies visited", value: data?.bibleVisited ?? 0, detail: "Active Bible studies reached", icon: Activity },
    { label: "Follow-ups due", value: data?.followupCount ?? 0, detail: "Current priority, as of today", icon: CalendarDays },
  ];
  const statuses = ["available", "assigned", "completed"].map(status => ({ status, count: data?.statuses[status] ?? 0 }));
  const previous = data?.previous ?? 0;
  const csvRows = [
    ["Ministry report", `${from} to ${to}`], ["City", selectedCity ? cityOptions.get(selectedCity) ?? selectedCity : "All cities"],
    ["Metric", "Value"], ...metrics.map((metric) => [metric.label, String(metric.value)]),
    ["Previous period visits", String(previous)], ["Territories worked", String(worked)], ["Territories completed", String(completed)],
    [], ["Visit trend", "Visits"], ...buckets.map((bucket) => [bucket.label, String(bucket.count)]),
    [], ["Publisher", "Visits recorded or joined", "People assigned"], ...publisherRows.map((row) => [row.full_name, String(row.visits), String(row.assigned)]),
    [], ["Territory status", "Count"], ...statuses.map((row) => [row.status, String(row.count)]),
  ];

  if (!data && !error) return <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />;
  return <><div className="mb-4 flex justify-end"><button type="button" disabled={syncing} onClick={() => void refresh()} className="rounded-lg border px-3 py-2 text-sm">Refresh Reports</button></div>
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
        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {metrics.map(({ label, value, detail, icon: Icon }) => <article key={label} className={panel}><Icon size={20} className="text-accent" /><p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{label}</p><p className="text-3xl font-bold">{value.toLocaleString()}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p></article>)}
        </section>
        <section className={panel}>
          <h3 className="font-semibold">Visit trend</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{bucketByMonth ? "Monthly totals" : "Totals in seven-day periods"}</p>
          <div className="mt-4 space-y-3">{buckets.map((bucket) => <div key={bucket.key} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 text-sm"><span className="text-xs text-slate-500 dark:text-slate-400">{bucket.label}</span><div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-accent" style={{ width: `${bucket.count / maxBucket * 100}%` }} /></div><span className="text-right font-medium">{bucket.count}</span></div>)}</div>
        </section>
        <section className="grid items-start gap-5 lg:grid-cols-2">
          <div className={panel}><h3 className="font-semibold">Follow-up priorities</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Current overdue People, regardless of the date range. Showing up to 12.</p>
            {followUps.length === 0 ? <p className="mt-4 text-sm text-slate-500">No follow-ups due.</p> : <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">{followUps.slice(0, 12).map((person) => <Link key={person.id} href={`/contacts/${person.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-accent"><div><p className="text-sm font-medium">{person.contact_name}</p><p className="text-xs text-slate-500">Last visit {person.lastVisited ? formatDate(person.lastVisited) : "not recorded"}</p></div><span className={`rounded-full px-2 py-1 text-xs ${followUpColorClasses[person.color]}`}>{({ red: "Follow-up: 1+ year", orange: "Follow-up: 6+ months", yellow: "Follow-up: 2+ months" })[person.color]}</span></Link>)}</div>}
          </div>
          <div className={panel}><div className="flex items-center gap-2"><MapIcon size={19} className="text-accent" /><h3 className="font-semibold">Territory progress</h3></div><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Current status and activity in the selected period.</p>
            <div className="mt-4 grid grid-cols-3 gap-2">{statuses.map((status) => <div key={status.status} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-xl font-bold">{status.count}</p><p className="text-xs capitalize text-slate-500 dark:text-slate-400">{status.status}</p></div>)}</div>
            <p className="mt-4 text-sm">{worked} territories worked · {completed} completed</p>
          </div>
        </section>
        <section className={panel}><div className="flex items-center gap-2"><UserRound size={19} className="text-accent" /><h3 className="font-semibold">Publisher activity</h3></div><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Visits recorded or joined in this period. A visit can count for multiple publishers.</p>
          <div className="mt-4 overflow-x-auto print:hidden"><table className="w-full text-left text-sm"><thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-700"><tr><th className="py-2">Publisher</th><th className="py-2 text-right">Visits</th><th className="py-2 text-right">People assigned</th></tr></thead><tbody>{publisherPage.items.map((row) => <tr key={row.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800"><td className="py-3"><Link href={`/publishers/${row.id}`} className="font-medium hover:text-accent">{row.full_name}</Link></td><td className="py-3 text-right">{row.visits}</td><td className="py-3 text-right">{row.assigned}</td></tr>)}</tbody></table></div>
          <table className="mt-4 hidden w-full text-left text-sm print:table"><thead><tr><th>Publisher</th><th>Visits</th><th>People assigned</th></tr></thead>
            <tbody>{publisherRows.map(row => <tr key={row.id}><td className="py-2">{row.full_name}</td><td>{row.visits}</td><td>{row.assigned}</td></tr>)}</tbody></table>
          {publisherRows.length === 0 ? <p className="mt-3 text-sm text-slate-500">No publishers to display.</p> : <div className="print:hidden"><Pagination {...publisherPage} /></div>}
        </section>
      </>}
    </div>
</>;
}
