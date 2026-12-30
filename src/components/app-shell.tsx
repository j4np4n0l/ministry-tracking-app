import { cache } from "react";
import AppShellClient from "@/components/app-shell-client";
import { createClient, getCurrentUser, getViewerPreferences } from "@/lib/supabase/server";
import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<typeof AppShellClient>, "initialCongregationName" | "initialCongregationPhoto" | "avatar" | "initialLightAccentColor" | "initialDarkAccentColor" | "viewerId">;

const getCongregationName = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("congregation_settings")
    .select("congregation_name, photo_path")
    .eq("id", 1)
    .maybeSingle();

  return { name: data?.congregation_name || "Congregation Workspace", photo: data?.photo_path as string | null ?? null };
});

const getShellPreferences = cache(async () => {
  const { data: { user } } = await getCurrentUser();
  if (!user) return null;
  const { data } = await getViewerPreferences(user.id);
  return { id: user.id, ...data };
});

export default async function AppShell(props: Props) {
  const [congregationName, preferences] = await Promise.all([getCongregationName(), getShellPreferences()]);
  const avatar = preferences?.photo_path ? { id: preferences.id, path: preferences.photo_path as string } : null;
  return <AppShellClient {...props} avatar={avatar} viewerId={preferences?.id} initialLightAccentColor={preferences?.light_accent_color ?? props.initialAccentColor} initialDarkAccentColor={preferences?.dark_accent_color ?? "#7C3AED"} initialCongregationName={congregationName.name} initialCongregationPhoto={congregationName.photo} />;
}
