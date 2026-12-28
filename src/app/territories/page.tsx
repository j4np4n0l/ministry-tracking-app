import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import TerritoriesManager from "./territories-manager";

export default async function TerritoriesPage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, role, group_id, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) redirect("/login");

  const [territoriesResult, publishersResult, groupsResult, citiesResult, peopleResult, historyResult] = await Promise.all([
    supabase.from("territories").select("id, name, description, status, group_id, city_id, map_url, assigned_publisher_id, boundary_geojson, created_at, updated_at").order("name"),
    supabase.from("profiles").select("id, full_name").neq("role", "circuit_overseer").eq("is_active", true).order("full_name"),
    supabase.from("groups").select("id, name").order("name"),
    supabase.from("cities").select("id, name").order("name"),
    supabase.from("contacts").select("id, contact_name, city, latitude, longitude, territory_id").eq("is_archived", false).order("contact_name"),
    supabase.from("territory_history").select("id, territory_id, action, publisher_id, group_id, worked_at, notes, recorded_by, created_at").order("worked_at", { ascending: false }).order("created_at", { ascending: false }),
  ]);

  const initialError = territoriesResult.error || publishersResult.error || groupsResult.error || citiesResult.error || peopleResult.error || historyResult.error;
  const territories = territoriesResult.data ?? [];
  const publishers = publishersResult.data ?? [];
  const groups = groupsResult.data ?? [];
  const cities = citiesResult.data ?? [];
  const people = peopleResult.data ?? [];
  const history = historyResult.data ?? [];

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"}
      initialThemeMode={profile.theme_preference || "system"}
    >
      <TerritoriesManager
        currentUserId={user.id}
        currentGroupId={profile.group_id}
        role={profile.role}
        territories={territories}
        publishers={publishers}
        groups={groups}
        cities={cities}
        people={people}
        history={history}
        loadError={initialError?.message ?? null}
      />
    </AppShell>
  );
}
