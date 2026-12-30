import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import PersonalWorkspace from "@/components/planner/personal-workspace";
import PlannerNoticesCache from "./planner-notices-cache";

export default async function PlannerPage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).single();
  if (!profile?.is_active) redirect("/login");
  return <AppShell fullName={profile.full_name} role={profile.role} initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
    <PersonalWorkspace ownerId={user.id} />
    <div className="mt-5">
      <PlannerNoticesCache key={`${user.id}:${profile.role}`} userId={user.id} role={profile.role} />
    </div>
  </AppShell>;
}
