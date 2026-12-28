import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import FeedbackWorkspace from "@/components/feedback-workspace";

export default async function FeedbackPage() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await client.from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).single();
  if (!profile?.is_active) redirect("/login");
  return <AppShell fullName={profile.full_name} role={profile.role}
    initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
    <FeedbackWorkspace userId={user.id} isElder={profile.role === "admin"} />
  </AppShell>;
}
