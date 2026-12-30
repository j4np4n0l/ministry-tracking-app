"use client";
import { schedulePageRefresh } from "@/lib/people-device-cache";
import { startTransition, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, ClipboardList, TrendingUp, UserRound, Users } from "lucide-react";
import { roleLabel } from "@/lib/role-label";
import { directoryRevision, readPageSnapshot, writePageSnapshot } from "@/lib/people-device-cache";
import { loadDashboard } from "./dashboard-action";
type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
function formatVisitDate(dateString: string) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}


export default function DashboardCache({ userId, fullName, role }: { userId: string; fullName: string; role: string }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let active = true;
    let cancelRefresh = () => {};
    let pending = false;
    const key = `${userId}:${role}`;
    async function sync() {
      if (!active || pending) return;
      pending = true;
      const revision = directoryRevision();
      setSyncing(true);
      setError("");
      try {
        const next = await loadDashboard(userId);
        if (!active || revision !== directoryRevision()) return;
        startTransition(() => setData((previous) => previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
        void writePageSnapshot("dashboard", key, next, revision);
      } catch { if (active) setError("Dashboard could not be refreshed. Please retry."); }
      finally { pending = false; if (active) setSyncing(false); }
    }
    refresh.current = () => { void sync(); };
    void (async () => {
      const cached = await readPageSnapshot<Dashboard>("dashboard", key);
      if (!active) return;
      if (cached) setData(cached.data);
      if (cached && Date.now() - cached.savedAt > 60000) cancelRefresh = schedulePageRefresh(() => void sync());
      else if (!cached) void sync();
    })();
    const changed = () => { void sync(); };
    window.addEventListener("people-directory-changed", changed);
    return () => { cancelRefresh(); active = false; window.removeEventListener("people-directory-changed", changed); };
  }, [userId, role]);
  if (!data) return <div className="space-y-3"><button type="button" onClick={() => refresh.current()} className="rounded-lg border px-3 py-2 text-sm">Refresh Dashboard</button>{error ? <p role="alert">{error}</p> : <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}</div>;
  const stats = [
    {
      label: "Total People",
      value: data.peopleCount?.toLocaleString() ?? "—",
      icon: Users,
      description: "Active people records",
    },
    {
      label: "Recorded Visits",
      value: data.visitCount?.toLocaleString() ?? "—",
      icon: ClipboardList,
      description: "All recorded visits",
    },
    {
      label: "Publishers",
      value: data.publisherCount?.toLocaleString() ?? "—",
      icon: UserRound,
      description: "Registered active accounts",
    },
    {
      label: "Follow-ups Due",
      value: data.overdueFollowUpCount?.toLocaleString() ?? "—",
      icon: CalendarDays,
      description: "Bible studies 1+ month overdue, or anyone 3+ months",
    },
  ];

  return <>
    <div className="mb-4 flex justify-end"><button type="button" disabled={syncing} onClick={() => refresh.current()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700">Refresh Dashboard</button></div>
    {error && <p role="alert">{error}</p>}
      <div className="space-y-8">
        <section>
          <p className="text-sm font-medium" style={{ color: "var(--accent-color)" }}>
            Congregation overview
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Welcome back, {fullName.split(" ")[0]}.
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Here&apos;s an overview of your ministry records and activity.
          </p>
        </section>

        <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="rounded-2xl border border-slate-200 min-w-0 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
                  <div className="rounded-xl p-2 sm:p-3" style={{ backgroundColor: "color-mix(in srgb, var(--accent-color) 10%, transparent)", color: "var(--accent-color)" }}>
                    <Icon size={21} />
                  </div>
                </div>
                <p className="mt-2 text-xl font-bold tracking-tight sm:mt-5 sm:text-3xl">{stat.value}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{stat.description}</p>
              </div>
            );
          })}
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <TrendingUp size={22} />
              </div>
              <div>
                <h3 className="font-semibold">Ministry Activity</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">Visits recorded over the last six months</p>
              </div>
            </div>

            {data.activityError ? (
              <p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
                Visit activity could not be loaded. Please refresh the page.
              </p>
            ) : (
              <>
                <div className="mt-7 flex h-40 items-end gap-3" aria-label="Visits recorded by month over the last six months">
                  {data.monthlyActivity.map((month) => (
                    <div key={month.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{month.count}</span>
                      <div className="flex h-28 w-full items-end">
                        <div
                          className="mx-auto w-full max-w-12 rounded-t-lg bg-accent transition-[height]"
                          style={{ height: `${Math.max((month.count / data.maxMonthlyVisits) * 100, month.count ? 8 : 2)}%`, opacity: month.count ? 1 : 0.22 }}
                          title={`${month.count} visits in ${month.label}`}
                        />
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{month.label}</span>
                    </div>
                  ))}
                </div>
                {!data.monthlyActivity.some((month) => month.count > 0) && (
                  <p className="mt-3 text-center text-sm text-slate-500 dark:text-slate-400">
                    Visits you record will appear here.
                  </p>
                )}
              </>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-semibold">Quick Overview</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Your workspace at a glance</p>
            <div className="mt-6 space-y-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Account role</span>
                <span className="font-medium">{roleLabel(role)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Account status</span>
                <span className="font-medium text-emerald-600">Active</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Workspace</span>
                <span className="font-medium">Connected</span>
              </div>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-5 dark:border-slate-800">
            <div>
              <h3 className="font-semibold">Recent visits</h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">The latest ministry activity recorded</p>
            </div>
            <Link href="/visits" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
              All visits <ArrowUpRight size={16} />
            </Link>
          </div>
          {data.recentVisits === null ? (
            <p className="p-6 text-sm text-red-700 dark:text-red-300">Recent visits could not be loaded. Please refresh the page.</p>
          ) : data.recentVisits?.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentVisits.map((visit) => {
                const person = Array.isArray(visit.contacts) ? visit.contacts[0] : visit.contacts;
                return (
                  <li key={visit.id} className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <Link href={person ? `/contacts/${person.id}` : "/visits"} className="font-medium hover:text-accent">
                        {person?.contact_name ?? "Unknown person"}
                      </Link>
                      <p className="mt-1 truncate text-sm text-slate-500 dark:text-slate-400">
                        {[visit.topic, person?.city].filter(Boolean).join(" · ") || "No visit details"}
                      </p>
                    </div>
                    <time dateTime={visit.date_visited} className="shrink-0 text-sm text-slate-500 dark:text-slate-400">
                      {formatVisitDate(visit.date_visited)}
                    </time>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-6 py-10 text-center">
              <p className="font-medium">No visits recorded yet</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Add a visit to see it in your activity overview.</p>
              <Link href="/visits" className="mt-4 inline-flex text-sm font-medium text-accent hover:underline">Go to visits</Link>
            </div>
          )}
        </section>
      </div>
  </>;
}
