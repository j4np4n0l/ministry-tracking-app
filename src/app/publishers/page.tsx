import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import PublisherDirectoryCache from "./publisher-directory-cache";

export default async function PublishersPage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) redirect("/login");

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"}
      initialThemeMode={profile.theme_preference || "system"}
    >
      <PublisherDirectoryCache key={`${user.id}:${profile.role}`} userId={user.id} role={profile.role} />
    </AppShell>
  );
}
