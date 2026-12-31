"use server";

import { createClient, getCurrentUser } from "@/lib/supabase/server";
import type { PublisherSummary } from "./publishers-directory";

export async function loadPublisherDirectory(expectedUserId: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Account access restricted.");
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);
  const thirtyDaysAgo = cutoff.toISOString().slice(0, 10);
  const [publishersResult, groupsResult, countsResult] = await Promise.all([
    supabase.from("profiles").select("id, full_name, group_id, role, photo_path").eq("is_active", true).order("full_name"),
    supabase.from("groups").select("id, name").order("name"),
    supabase.rpc("publisher_activity_counts", { p_since: thirtyDaysAgo }),
  ]);

  const loadError = publishersResult.error || groupsResult.error;
  if (loadError) console.error("Publisher directory read failed", {
    profiles: publishersResult.error?.message, groups: groupsResult.error?.message,
  });
  const publishers = (publishersResult.data ?? []).filter((p) => profile.role === "admin" || p.role !== "circuit_overseer");
  const groups = groupsResult.data ?? [];
  const groupNames = new Map(groups.map((group) => [group.id, group.name]));
  type Counts = { publisher_id: string; assigned_people: number; visits_last_30_days: number };
  const counts = new Map<string, Counts>((countsResult.data as Counts[] | null ?? []).map(row => [row.publisher_id, row]));
  const summaries: PublisherSummary[] = publishers.map((publisher) => ({
    id: publisher.id,
    full_name: publisher.full_name,
    photo_path: publisher.photo_path ?? null,
    role: publisher.role,
    group_name: publisher.group_id ? groupNames.get(publisher.group_id) ?? null : null,
    assigned_people: counts.get(publisher.id)?.assigned_people ?? 0,
    visits_last_30_days: counts.get(publisher.id)?.visits_last_30_days ?? 0,
  }));

  if (loadError || countsResult.error) throw new Error("Publisher information could not be loaded.");
  return { publishers: summaries, groups, canManageGroups: profile.role === "admin", canCreateAdmin: profile.role === "admin" };
}
