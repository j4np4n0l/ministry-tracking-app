import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import DataMigrationWorkspace from "@/components/data-migration-workspace";

export default async function DataMigrationPage() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await client.from("profiles")
    .select("full_name,role,is_active,accent_color,theme_preference").eq("id",user.id).single();
  if (!profile?.is_active || profile.role !== "admin") redirect("/settings");
  const { data: owner } = await client.rpc("is_installation_owner", { p_user: user.id });
  if (owner !== true) redirect("/settings");
  return <AppShell fullName={profile.full_name} role={profile.role} initialAccentColor={profile.accent_color || "#2563EB"}
    initialThemeMode={profile.theme_preference || "system"}><DataMigrationWorkspace userId={user.id} /></AppShell>;
}
