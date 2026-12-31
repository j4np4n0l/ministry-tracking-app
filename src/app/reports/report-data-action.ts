"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export type ReportSummary = {
  visits: number; previous: number; peopleVisited: number; bibleVisited: number;
  followupCount: number; followups: { id: string; contact_name: string; lastVisited: string | null; color: "red" | "orange" | "yellow" }[];
  worked: number; completed: number; statuses: Record<string, number>;
  publishers: { id: string; full_name: string; visits: number; assigned: number }[];
  trend: { day: string; total: number }[]; cities: { name: string; key: string }[];
};

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function todayInManila() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day");
}
export async function loadReportData(expectedUserId: string, from: string, to: string, city: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  const today = todayInManila();
  if (!validDate(from) || !validDate(to) || from > to || to > today || Date.parse(to) - Date.parse(from) > 365 * 86400000 || city.length > 200)
    throw new Error("Invalid report filters.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ministry_report_summary", { p_from: from, p_to: to, p_today: today, p_city: city || null });
  if (error) throw new Error("Reports could not be calculated.");
  return data as ReportSummary;
}
