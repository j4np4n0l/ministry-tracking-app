import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { collectPages } from "@/lib/supabase/collect-pages";
import PublishersDirectory, { type PublisherSummary } from "./publishers-directory";

export default async function PublishersPage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) redirect("/login");

  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);
  const thirtyDaysAgo = cutoff.toISOString().slice(0, 10);
  const [publishersResult, groupsResult, contactsResult, visitsResult] = await Promise.all([
    supabase.from("profiles").select("id, full_name, group_id, role, photo_path").eq("is_active", true).order("full_name"),
    supabase.from("groups").select("id, name").order("name"),
    collectPages((from, to) => supabase.from("contacts").select("id, assigned_publisher_id")
      .eq("is_archived", false).not("assigned_publisher_id", "is", null).order("id").range(from, to)),
    collectPages((from, to) => supabase.from("visits")
      .select("id, date_visited, assigned_publisher_id, visit_participants(publisher_id)")
      .gte("date_visited", thirtyDaysAgo).order("id").range(from, to)),
  ]);

  const loadError = publishersResult.error || groupsResult.error;
  if (loadError) console.error("Publisher directory read failed", {
    profiles: publishersResult.error?.message, groups: groupsResult.error?.message,
  });
  const publishers = (publishersResult.data ?? []).filter((p) => profile.role === "admin" || p.role !== "circuit_overseer");
  const groups = groupsResult.data ?? [];
  const groupNames = new Map(groups.map((group) => [group.id, group.name]));
  const assignedPeopleCounts = new Map<string, number>();
  for (const person of contactsResult.data ?? []) {
    if (person.assigned_publisher_id) assignedPeopleCounts.set(person.assigned_publisher_id, (assignedPeopleCounts.get(person.assigned_publisher_id) ?? 0) + 1);
  }

  const activityByPublisher = new Map<string, { visitsLast30Days: number }>();
  const countedPublishersByVisit = new Map<string, Set<string>>();
  const addVisitActivity = (publisherId: string | null, visitId: string, dateVisited: string) => {
    if (!publisherId) return;
    const counted = countedPublishersByVisit.get(visitId) ?? new Set<string>();
    if (counted.has(publisherId)) return;
    counted.add(publisherId);
    countedPublishersByVisit.set(visitId, counted);

    const summary = activityByPublisher.get(publisherId) ?? { visitsLast30Days: 0 };
    if (dateVisited >= thirtyDaysAgo) summary.visitsLast30Days += 1;
    activityByPublisher.set(publisherId, summary);
  };
  for (const visit of visitsResult.data ?? []) {
    addVisitActivity(visit.assigned_publisher_id, visit.id, visit.date_visited);
    for (const participant of visit.visit_participants ?? [])
      addVisitActivity(participant.publisher_id, visit.id, visit.date_visited);
  }

  const summaries: PublisherSummary[] = publishers.map((publisher) => ({
    id: publisher.id,
    full_name: publisher.full_name,
    photo_path: publisher.photo_path ?? null,
    role: publisher.role,
    group_name: publisher.group_id ? groupNames.get(publisher.group_id) ?? null : null,
    assigned_people: assignedPeopleCounts.get(publisher.id) ?? 0,
    visits_last_30_days: activityByPublisher.get(publisher.id)?.visitsLast30Days ?? 0,
  }));

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"}
      initialThemeMode={profile.theme_preference || "system"}
    >
      <div className="space-y-6">
        {loadError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">Some publisher information could not be loaded. Refresh the page to try again.</div>}
        <PublishersDirectory publishers={summaries} groups={groups} canManageGroups={profile.role === "admin"} canCreateAdmin={profile.role === "admin"} />
      </div>
    </AppShell>
  );
}
