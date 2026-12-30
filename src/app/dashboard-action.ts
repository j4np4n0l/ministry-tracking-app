"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { collectPages } from "@/lib/supabase/collect-pages";
import { getFollowUpStatus } from "@/lib/follow-up-status";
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
    activityResults,
    { data: recentVisits, error: recentVisitsError },
    { data: peopleForFollowUp, error: followUpPeopleError },
  ] = await Promise.all([
    supabase.from("contacts").select("*", { count: "exact", head: true }).eq("is_archived", false),
    supabase.from("visits").select("*", { count: "exact", head: true }),
    supabase.from("profiles").select("id", { count: "exact", head: true }).neq("role", "circuit_overseer").eq("is_active", true),
    Promise.all(months.map((month) => supabase.from("visits")
      .select("id", { count: "exact", head: true })
      .gte("date_visited", `${month.key}-01`)
      .lt("date_visited", nextMonthStart(month.key)))),
    supabase
      .from("visits")
      .select("id, date_visited, topic, contacts ( id, contact_name, city )")
      .order("date_visited", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5),
    collectPages((from, to) => supabase.from("contacts")
      .select("id, bible_study, interest_status, created_at, date_recorded, visits(date_visited)")
      .eq("is_archived", false).order("id")
      .order("date_visited", { referencedTable: "visits", ascending: false })
      .limit(1, { referencedTable: "visits" }).range(from, to)),
  ]);

  const overdueFollowUpCount = (peopleForFollowUp ?? []).filter((person) =>
    getFollowUpStatus({
      ...person,
      last_visited: person.visits?.[0]?.date_visited ?? null,
    }).isOverdue
  ).length;

  const monthlyActivity = months.map((month, index) => ({ ...month, count: activityResults[index].count ?? 0 }));
  const maxMonthlyVisits = Math.max(...monthlyActivity.map((month) => month.count), 1);


  return {
    peopleCount: peopleError ? null : peopleCount ?? 0,
    visitCount: visitCountError ? null : visitCount ?? 0,
    publisherCount: publisherError ? null : publisherCount ?? 0,
    overdueFollowUpCount: followUpPeopleError ? null : overdueFollowUpCount,
    monthlyActivity, maxMonthlyVisits, activityError: activityResults.some((result) => Boolean(result.error)),
    recentVisits: recentVisitsError ? null : recentVisits ?? [],
  };
}
