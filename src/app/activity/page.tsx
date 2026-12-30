import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import ActivityCache from "./activity-cache";
export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) redirect("/login");
  const params = await searchParams;
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? "1", 10) || 1));
  return <AppShell fullName={profile.full_name} role={profile.role} initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
    <ActivityCache key={`${user.id}:${profile.role}:${page}`} userId={user.id} role={profile.role} page={page} />
  </AppShell>;
}
