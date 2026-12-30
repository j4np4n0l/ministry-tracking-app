"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
export async function loadGroups(expectedUserId: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Account access restricted.");
  const [groupsResult, publishersResult, territoriesResult] = await Promise.all([
    supabase.from("groups").select("id, name, created_at").order("name"),
    supabase.from("profiles").select("id, full_name, group_id").eq("is_active", true).neq("role", "circuit_overseer").order("full_name"),
    supabase.from("territories").select("id, group_id").not("group_id", "is", null),
  ]);

  const loadError = groupsResult.error || publishersResult.error || territoriesResult.error;
  const groups = groupsResult.data ?? [];
  const publishers = publishersResult.data ?? [];
  const territoryCounts = (territoriesResult.data ?? []).reduce<Record<string, number>>((counts, territory) => {
    if (territory.group_id) counts[territory.group_id] = (counts[territory.group_id] ?? 0) + 1;
    return counts;
  }, {});

  if (loadError) throw new Error("Groups could not be loaded.");
  return { groups, publishers, territoryCounts };
}
