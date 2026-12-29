import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { getFollowUpStatus } from "@/lib/follow-up-status";
import { roleLabel } from "@/lib/role-label";
import { ArrowUpRight, CalendarDays, ClipboardList, TrendingUp, UserRound, Users } from "lucide-react";

function getRecentMonths() {
  const now = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleDateString(undefined, { month: "short" }),
    };
  });
}

function formatVisitDate(dateString: string) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getCurrentUser();

  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-bold">Account Access Restricted</h1>
          <p className="mt-2 text-gray-500">
            Your account is not active or has not been configured. Please contact your elder.
          </p>
        </div>
      </main>
    );
  }

  const months = getRecentMonths();
  const [
    { count: peopleCount, error: peopleError },
    { count: visitCount, error: visitCountError },
    { count: publisherCount, error: publisherError },
    { data: activityVisits, error: activityError },
    { data: recentVisits, error: recentVisitsError },
    { data: peopleForFollowUp, error: followUpPeopleError },
    { data: visitsForFollowUp, error: followUpVisitsError },
  ] = await Promise.all([
    supabase.from("contacts").select("*", { count: "exact", head: true }).eq("is_archived", false),
    supabase.from("visits").select("*", { count: "exact", head: true }),
    supabase.from("profiles").select("id", { count: "exact", head: true }).neq("role", "circuit_overseer").eq("is_active", true),
    supabase
      .from("visits")
      .select("date_visited")
      .gte("date_visited", `${months[0].key}-01`),
    supabase
      .from("visits")
      .select("id, date_visited, topic, contacts ( id, contact_name, city )")
      .order("date_visited", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("contacts")
      .select("id, bible_study, interest_status, created_at, date_recorded")
      .eq("is_archived", false),
    supabase
      .from("visits")
      .select("contact_id, date_visited")
      .order("date_visited", { ascending: false }),
  ]);

  const latestVisitByPerson = new Map<string, string>();
  (visitsForFollowUp ?? []).forEach((visit) => {
    if (!latestVisitByPerson.has(visit.contact_id)) {
      latestVisitByPerson.set(visit.contact_id, visit.date_visited);
    }
  });
  const overdueFollowUpCount = (peopleForFollowUp ?? []).filter((person) =>
    getFollowUpStatus({
      ...person,
      last_visited: latestVisitByPerson.get(person.id) ?? null,
    }).isOverdue
  ).length;

  const visitCounts = new Map(months.map((month) => [month.key, 0]));
  (activityVisits ?? []).forEach((visit) => {
    const key = visit.date_visited.slice(0, 7);
    if (visitCounts.has(key)) visitCounts.set(key, (visitCounts.get(key) ?? 0) + 1);
  });
  const monthlyActivity = months.map((month) => ({ ...month, count: visitCounts.get(month.key) ?? 0 }));
  const maxMonthlyVisits = Math.max(...monthlyActivity.map((month) => month.count), 1);

  const stats = [
    {
      label: "Total People",
      value: peopleError ? "—" : (peopleCount ?? 0).toLocaleString(),
      icon: Users,
      description: "Active people records",
    },
    {
      label: "Recorded Visits",
      value: visitCountError ? "—" : (visitCount ?? 0).toLocaleString(),
      icon: ClipboardList,
      description: "All recorded visits",
    },
    {
      label: "Active Publishers",
      value: publisherError ? "—" : (publisherCount ?? 0).toLocaleString(),
      icon: UserRound,
      description: "Registered active accounts",
    },
    {
      label: "Follow-ups Due",
      value: followUpPeopleError || followUpVisitsError ? "—" : overdueFollowUpCount.toLocaleString(),
      icon: CalendarDays,
      description: "Bible studies 1+ month overdue, or anyone 3+ months",
    },
  ];

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"}
      initialThemeMode={profile.theme_preference || "system"}
    >
      <div className="space-y-8">
        <section>
          <p className="text-sm font-medium" style={{ color: "var(--accent-color)" }}>
            Congregation overview
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Welcome back, {profile.full_name.split(" ")[0]}.
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Here&apos;s an overview of your ministry records and activity.
          </p>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
                  <div className="rounded-xl p-3" style={{ backgroundColor: "color-mix(in srgb, var(--accent-color) 10%, transparent)", color: "var(--accent-color)" }}>
                    <Icon size={21} />
                  </div>
                </div>
                <p className="mt-5 text-3xl font-bold tracking-tight">{stat.value}</p>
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

            {activityError ? (
              <p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
                Visit activity could not be loaded. Please refresh the page.
              </p>
            ) : (
              <>
                <div className="mt-7 flex h-40 items-end gap-3" aria-label="Visits recorded by month over the last six months">
                  {monthlyActivity.map((month) => (
                    <div key={month.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{month.count}</span>
                      <div className="flex h-28 w-full items-end">
                        <div
                          className="mx-auto w-full max-w-12 rounded-t-lg bg-accent transition-[height]"
                          style={{ height: `${Math.max((month.count / maxMonthlyVisits) * 100, month.count ? 8 : 2)}%`, opacity: month.count ? 1 : 0.22 }}
                          title={`${month.count} visits in ${month.label}`}
                        />
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{month.label}</span>
                    </div>
                  ))}
                </div>
                {!activityVisits?.length && (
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
                <span className="font-medium">{roleLabel(profile.role)}</span>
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
          {recentVisitsError ? (
            <p className="p-6 text-sm text-red-700 dark:text-red-300">Recent visits could not be loaded. Please refresh the page.</p>
          ) : recentVisits?.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentVisits.map((visit) => {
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
    </AppShell>
  );
}
