"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
export async function loadTerritories(expectedUserId: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Account access restricted.");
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

  if (initialError) throw new Error("Territories could not be loaded.");
  return { territories, publishers, groups, cities, people, history };
}
