import { redirect } from "next/navigation";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import AppShell from "@/components/app-shell";
import VisitsList from "./visits-list";
import { collectPages } from "@/lib/supabase/collect-pages";
import { loadVisitPage } from "@/lib/supabase/visit-pages";

export default async function VisitsPage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles")
    .select("id, full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).single();
  if (!profile?.is_active) redirect("/login");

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

  return <AppShell fullName={profile.full_name} role={profile.role}
    initialAccentColor={profile.accent_color} initialThemeMode={profile.theme_preference}>
    <VisitsList initialVisits={visits} contacts={contactsResult.data} publishers={publishers}
      currentUserId={user.id} role={profile.role}
      initialStats={{ total: totalResult.count ?? 0, month: monthResult.count ?? 0, people: peopleResult.count ?? 0 }} />
  </AppShell>;
}
