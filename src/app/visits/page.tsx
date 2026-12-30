import { redirect } from "next/navigation";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import AppShell from "@/components/app-shell";
import VisitDirectoryCache from "./visit-directory-cache";

export default async function VisitsPage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles")
    .select("id, full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).single();
  if (!profile?.is_active) redirect("/login");


  return <AppShell fullName={profile.full_name} role={profile.role}
    initialAccentColor={profile.accent_color} initialThemeMode={profile.theme_preference}>
    <VisitDirectoryCache userId={user.id} role={profile.role} />
  </AppShell>;
}
