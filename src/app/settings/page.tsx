
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import ThemeCustomizer from "./theme-customizer";
import DeletionRequestsManager from "./deletion-requests-manager";
import MinistryApprovals from "./ministry-approvals";
import LogoutButton from "./logout-button";
import PinResetButton from "../publishers/[id]/pin-reset-button";
import ProfilePhotoSettings from "./profile-photo-settings";
import ProfileChangeRequestForm from "./profile-change-request-form";
import CongregationNameSettings from "./congregation-name-settings";
import { roleLabel } from "@/lib/role-label";
import Link from "next/link";
import FontCustomizer from "./font-customizer";
import { isFontChoice } from "@/lib/font-options";
import BackupWorkspace from "./backup-workspace";
import ClearCacheSettings from "./clear-cache-settings";
import OnlineUsers from "./online-users";

export default async function SettingsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("full_name, first_name, last_name, login_name, contact_email, photo_path, group_id, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (error || !profile || !profile.is_active) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Account Access Restricted</h1>
          <p className="mt-2 text-gray-500">
            Please contact your elder.
          </p>
        </div>
      </main>
    );
  }

  const { data: group } = profile.group_id
    ? await supabase.from("groups").select("name").eq("id", profile.group_id).maybeSingle()
    : { data: null };

  const { data: themeColors } = await supabase.from("profiles")
    .select("light_accent_color, dark_accent_color").eq("id", user.id).maybeSingle();
  const { data: fontProfile } = await supabase.from("profiles")
    .select("font_preference").eq("id", user.id).maybeSingle();
  const { data: installationOwner } = profile.role === "admin"
    ? await supabase.rpc("is_installation_owner", { p_user: user.id })
    : { data: false };

  const { data: congregation } = profile.role === "admin"
    ? await supabase.from("congregation_settings").select("congregation_name, photo_path").eq("id", 1).maybeSingle()
    : { data: null };

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"}
      initialThemeMode={profile.theme_preference || "system"}
    >
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Settings</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Manage your profile and customize your workspace.</p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          <h2 className="text-base font-semibold">Profile</h2>
          <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-lg font-semibold">{profile.full_name}</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{roleLabel(profile.role)}</p>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 sm:gap-x-8">
                <div><dt className="text-xs text-slate-500 dark:text-slate-400">Login name</dt><dd className="mt-1 break-all font-medium">{profile.login_name || user.email || "Not set"}</dd></div>
                <div><dt className="text-xs text-slate-500 dark:text-slate-400">Group</dt><dd className="mt-1 font-medium">{group?.name ?? "No group"}</dd></div>
                {profile.contact_email && <div><dt className="text-xs text-slate-500 dark:text-slate-400">Email address</dt><dd className="mt-1 break-all font-medium">{profile.contact_email}</dd></div>}
              </dl>
            </div>
            <PinResetButton publisherId={user.id} publisherName={profile.full_name} canViewPin canRegeneratePin={false} />
          </div>
          <ProfilePhotoSettings key={profile.photo_path ?? "no-photo"} id={user.id} name={profile.full_name} initialPath={profile.photo_path ?? null} />
          <ProfileChangeRequestForm key={`${user.id}:${profile.full_name}:${profile.first_name}:${profile.last_name}`} publisherId={user.id} fullName={profile.full_name} storedFirstName={profile.first_name} storedLastName={profile.last_name} role={profile.role} email={profile.contact_email ?? ""} />
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800"><LogoutButton /></div>
        </section>

        {profile.role === "admin" && <CongregationNameSettings key={congregation?.congregation_name ?? "Congregation"} currentName={congregation?.congregation_name ?? "Congregation"} photoPath={congregation?.photo_path ?? null} owner={installationOwner === true} />}
        {profile.role === "admin" && <DeletionRequestsManager viewerId={user.id} />}
        {profile.role === "ministerial_servant" && <MinistryApprovals role={profile.role} />}

        {installationOwner === true && <BackupWorkspace />}
        {installationOwner === true && <OnlineUsers />}

        {installationOwner === true && <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Data Migration</h2>
          <p className="mt-1 text-sm text-slate-500">Import AppSheet Records, Download a Template, or Export Data.</p>
          <Link href="/settings/data-migration" className="mt-3 inline-block rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white">Open Data Migration</Link>
        </section>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">App Feedback</h2>
          <p className="mt-1 text-sm text-slate-500">Request a Feature, Report a Bug, or Check Your Submissions.</p>
          <Link href="/feedback" className="mt-3 inline-block rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white">Open Feedback</Link>
        </section>

        <ClearCacheSettings />

        <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
          <h2 className="mb-4 text-base font-semibold">
            Appearance
          </h2>

          <ThemeCustomizer
            initialAccentColor={profile.accent_color || "#2563EB"}
            initialLightAccentColor={themeColors?.light_accent_color}
            initialDarkAccentColor={themeColors?.dark_accent_color ?? "#7C3AED"}
            initialThemeMode={profile.theme_preference || "system"}
          />
          <div className="mt-6"><FontCustomizer initialFont={isFontChoice(fontProfile?.font_preference) ? fontProfile.font_preference : "geist"} /></div>
        </div>
      </div>
    </AppShell>
  );
}
