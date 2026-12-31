"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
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

function nextMonthStart(month: string) {
  const next = new Date(`${month}-01T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString().slice(0, 10);
}


export async function loadDashboard(expectedUserId: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Account access restricted.");
  const months = getRecentMonths();
  const [
    { count: peopleCount, error: peopleError },
    { count: visitCount, error: visitCountError },
    { count: publisherCount, error: publisherError },
    { data: activityResults, error: activityError },
    { data: recentVisits, error: recentVisitsError },
    { data: overdueFollowUpCount, error: followUpPeopleError },
  ] = await Promise.all([
    supabase.from("contacts").select("*", { count: "exact", head: true }).eq("is_archived", false),
    supabase.from("visits").select("*", { count: "exact", head: true }),
    supabase.from("profiles").select("id", { count: "exact", head: true }).neq("role", "circuit_overseer").eq("is_active", true),
    supabase.rpc("dashboard_monthly_visits", { p_start: months[0].key + "-01", p_end: nextMonthStart(months[months.length - 1].key) }),
    supabase
      .from("visits")
      .select("id, date_visited, topic, contacts ( id, contact_name, city )")
      .order("date_visited", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.rpc("dashboard_followup_count", {
      p_today: new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()),
    }),
  ]);

  const counts = new Map<string, number>((activityResults ?? []).map((row: { month: string; total: number }) => [row.month.slice(0, 7), row.total]));
  const monthlyActivity = months.map(month => ({ ...month, count: counts.get(month.key) ?? 0 }));
  const maxMonthlyVisits = Math.max(...monthlyActivity.map((month) => month.count), 1);


  return {
    peopleCount: peopleError ? null : peopleCount ?? 0,
    visitCount: visitCountError ? null : visitCount ?? 0,
    publisherCount: publisherError ? null : publisherCount ?? 0,
    overdueFollowUpCount: followUpPeopleError ? null : Number(overdueFollowUpCount ?? 0),
    monthlyActivity, maxMonthlyVisits, activityError: Boolean(activityError),
    recentVisits: recentVisitsError ? null : recentVisits ?? [],
  };
}
