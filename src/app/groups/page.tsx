import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import GroupsManager from "./groups-manager";

export default async function GroupsPage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) redirect("/login");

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

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"}
      initialThemeMode={profile.theme_preference || "system"}
    >
      <GroupsManager
        role={profile.role}
        groups={groups}
        publishers={publishers}
        territoryCounts={territoryCounts}
        loadError={loadError?.message ?? null}
      />
    </AppShell>
  );
}
