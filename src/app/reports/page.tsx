import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import ReportCache from "./report-cache";
type Search = { from?: string | string[]; to?: string | string[]; city?: string | string[] };
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).single();
  if (profileError || !profile?.is_active) redirect("/login");

  const params = await searchParams;
  const normalized = { from: typeof params.from === "string" ? params.from : undefined, to: typeof params.to === "string" ? params.to : undefined, city: typeof params.city === "string" ? params.city : undefined };
  return <AppShell fullName={profile.full_name} role={profile.role} initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
    <ReportCache key={`${user.id}:${profile.role}:${JSON.stringify(normalized)}`} userId={user.id} role={profile.role} params={normalized} />
  </AppShell>;
}
