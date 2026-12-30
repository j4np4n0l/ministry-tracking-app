"use server";

import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { collectPages } from "@/lib/supabase/collect-pages";
import { loadVisitPage } from "@/lib/supabase/visit-pages";

export async function loadVisitDirectory(expectedUserId: string) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Account access restricted.");
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  const [contactsResult, publishersResult, totalResult, monthResult, peopleResult] = await Promise.all([
    collectPages((from, to) => supabase.from("contacts").select("id, contact_name")
      .eq("is_archived", false).order("contact_name").order("id").range(from, to)),
    supabase.from("profiles").select("id, full_name").neq("role", "circuit_overseer").eq("is_active", true).order("full_name"),
    supabase.from("visits").select("id", { count: "exact", head: true }),
    supabase.from("visits").select("id", { count: "exact", head: true }).gte("date_visited", monthStart).lt("date_visited", nextMonth),
    supabase.from("contacts").select("id, visits!inner(id)", { count: "exact", head: true }),
  ]);
  if (publishersResult.error || totalResult.error || monthResult.error || peopleResult.error) {
    throw new Error("Unable to load visit information.");
  }
  const publishers = publishersResult.data ?? [];
  const visits = await loadVisitPage(0, publishers);
  return { visits, contacts: contactsResult.data, publishers, initialStats: { total: totalResult.count ?? 0, month: monthResult.count ?? 0, people: peopleResult.count ?? 0 } };

}
