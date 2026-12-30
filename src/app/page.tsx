import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import DashboardCache from "./dashboard-cache";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await getCurrentUser();

  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-bold">Account Access Restricted</h1>
          <p className="mt-2 text-gray-500">
            Your account is not active or has not been configured. Please contact your elder.
          </p>
        </div>
      </main>
    );
  }

  return <AppShell fullName={profile.full_name} role={profile.role}
    initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
    <DashboardCache key={`${user.id}:${profile.role}`} userId={user.id} fullName={profile.full_name} role={profile.role} />
  </AppShell>;
}
