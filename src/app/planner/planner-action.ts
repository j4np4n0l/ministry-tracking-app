"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { collectPages } from "@/lib/supabase/collect-pages";
import { getFollowUpStatus } from "@/lib/follow-up-status";
import type { FollowUpNotice } from "@/components/planner/follow-up-notifications";
export async function loadPlannerNotices(expectedUserId: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Account access restricted.");
  let notices: FollowUpNotice[] = [];
  let noticeError = false;
  try {
    const { data: people } = await collectPages((from, to) => supabase.from("contacts")
      .select("id, contact_name, bible_study, interest_status, date_recorded, created_at, visits(date_visited)")
      .eq("assigned_publisher_id", user.id).eq("is_archived", false)
      .order("id").order("date_visited", { referencedTable: "visits", ascending: false })
      .limit(1, { referencedTable: "visits" }).range(from, to));
    notices = people.flatMap((person) => {
      const lastVisited = person.visits?.[0]?.date_visited ?? null;
      const status = getFollowUpStatus({ ...person, last_visited: lastVisited });
      const referenceDate = (lastVisited ?? person.date_recorded ?? person.created_at).slice(0, 10);
      if (!status.isOverdue) return [];
      return [{ id: `${person.id}:${referenceDate}`, personId: person.id, name: person.contact_name,
        color: status.color, label: status.label, referenceDate }];
    }).sort((a, b) => a.referenceDate.localeCompare(b.referenceDate));
  } catch {
    noticeError = true;
  }
  if (noticeError) throw new Error("Follow-ups could not be loaded.");
  return notices;
}
