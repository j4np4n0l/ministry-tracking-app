"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
type Person = { id: string; contact_name: string; city: string | null; bible_study: boolean; interest_status: string | null; created_at: string; date_recorded: string | null; is_archived: boolean; assigned_publisher_id: string | null; territory_id: string | null };
type Visit = { id: string; contact_id: string; date_visited: string; created_by: string | null };
type Participant = { id: string; visit_id: string; publisher_id: string | null };
type Publisher = { id: string; full_name: string; is_active: boolean };
type Territory = { id: string; name: string; status: string; city_id: string | null };
type History = { id: string; territory_id: string; action: string; worked_at: string };
type City = { id: string; name: string };
async function readRows<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await fetchPage(offset, offset + size - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}

function todayInManila() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dayDifference(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}


export async function loadReportData(expectedUserId: string, from: string, to: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  if (!validDate(from) || !validDate(to) || from > to || to > todayInManila() || dayDifference(from, to) > 365) throw new Error("Invalid report dates.");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Account access restricted.");
    const [people, visits, participants, publishers, territories, history, cities] = await Promise.all([
      readRows<Person>((a, b) => supabase.from("contacts").select("id, contact_name, city, bible_study, interest_status, created_at, date_recorded, is_archived, assigned_publisher_id, territory_id").order("id").range(a, b)),
      readRows<Visit>((a, b) => supabase.from("visits").select("id, contact_id, date_visited, created_by").order("id").range(a, b)),
      readRows<Participant>((a, b) => supabase.from("visit_participants").select("id, visit_id, publisher_id").order("id").range(a, b)),
      readRows<Publisher>((a, b) => supabase.from("profiles").select("id, full_name, is_active").neq("role", "circuit_overseer").order("id").range(a, b)),
      readRows<Territory>((a, b) => supabase.from("territories").select("id, name, status, city_id").order("id").range(a, b)),
      readRows<History>((a, b) => supabase.from("territory_history").select("id, territory_id, action, worked_at").gte("worked_at", from).lte("worked_at", to).order("id").range(a, b)),
      readRows<City>((a, b) => supabase.from("cities").select("id, name").order("id").range(a, b)),
    ]);
  return { people, visits, participants, publishers, territories, history, cities };
}
