"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import type { MapPerson, MapTerritory } from "./people-map-inner";
import type { FollowUpColor } from "@/lib/follow-up-status";

export type MapCluster = {
  key: string; latitude: number; longitude: number; territory_id: string | null;
  count: number; color: FollowUpColor;
};
export type MapData = { detail: boolean; bounds: MapBounds | null; people: MapPerson[]; clusters: MapCluster[]; territories: MapTerritory[] };
export type MapBounds = { south: number; west: number; north: number; east: number };
export type MapFilters = { search: string; assignment: string; study: string; followup: string };

export async function loadPeopleMap(expectedId: string, filters: MapFilters, bounds?: MapBounds): Promise<MapData> {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedId) throw new Error("Please sign in again.");
  const { search, assignment, study, followup } = filters;
  if (search.length > 200 || !["all","assigned","unassigned"].includes(assignment) ||
    !["all","yes","no"].includes(study) || !["all","needs-follow-up","not-due"].includes(followup)) throw new Error("Invalid filters.");
  if (bounds && !Object.values(bounds).every(Number.isFinite)) throw new Error("Invalid map bounds.");
  const client = await createClient();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const { data, error } = await client.rpc("people_map_data", {
    p_search: search, p_assignment: assignment, p_study: study, p_followup: followup, p_today: today,
    p_detail: Boolean(bounds), p_south: bounds?.south ?? null, p_west: bounds?.west ?? null,
    p_north: bounds?.north ?? null, p_east: bounds?.east ?? null,
  });
  if (error || !data) throw new Error("Map could not be loaded. Check the database update.");
  return data as MapData;
}
