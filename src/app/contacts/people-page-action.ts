"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export type PersonRow = {
  id: string; contact_name: string; age: number | null; age_range: string | null;
  province: string | null; city: string | null; address: string | null;
  latitude: number | null; longitude: number | null; bible_study: boolean;
  interest_status: string | null; assigned_publisher_id: string | null; territory_id: string | null;
  created_at: string; date_recorded: string | null; last_visited: string | null;
  publisher_name: string; publisher_link_id: string | null; former_publisher_name: string | null;
};
export type PeoplePage = {
  contacts: PersonRow[]; total: number;
  stats: { people: number; studies: number; unassigned: number; due: number };
};
export async function loadPeoplePage(expectedId: string, page = 1, search = "", assignment = "all", study = "all", followup = "all") {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedId) throw new Error("Please sign in again.");
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || search.length > 200 ||
    !["all", "assigned", "unassigned"].includes(assignment) || !["all", "yes", "no"].includes(study) ||
    !["all", "needs-follow-up", "not-due"].includes(followup)) throw new Error("Invalid People filters.");
  const supabase = await createClient();
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const { data, error } = await supabase.rpc("people_directory_page", {
    p_page: page, p_search: search, p_assignment: assignment, p_study: study, p_followup: followup, p_today: parts,
  });
  if (error || !data) throw new Error("People could not be loaded. Check the database update.");
  return data as PeoplePage;
}
export async function loadPeopleStart(expectedId: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedId) throw new Error("Please sign in again.");
  const supabase = await createClient();
  const [page, publishers] = await Promise.all([
    loadPeoplePage(expectedId),
    supabase.from("profiles").select("id, full_name").eq("is_active", true).neq("role", "circuit_overseer").order("full_name"),
  ]);
  if (publishers.error) throw new Error("Publishers could not be loaded.");
  return { page, publishers: publishers.data ?? [] };
}
