import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import PersonalWorkspace from "@/components/planner/personal-workspace";
import FollowUpNotifications, { type FollowUpNotice } from "@/components/planner/follow-up-notifications";
import { collectPages } from "@/lib/supabase/collect-pages";
import { getFollowUpStatus } from "@/lib/follow-up-status";

export default async function PlannerPage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).single();
  if (!profile?.is_active) redirect("/login");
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
  return <AppShell fullName={profile.full_name} role={profile.role} initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
    <div className="mb-5">
      {noticeError ? <p role="alert" className="text-sm text-red-600">Could not load follow-up notifications. Refresh to try again.</p>
        : <FollowUpNotifications ownerId={user.id} notices={notices} />}
    </div>
    <PersonalWorkspace ownerId={user.id} />
  </AppShell>;
}
