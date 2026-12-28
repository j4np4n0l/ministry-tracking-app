import type { SupabaseClient } from "@supabase/supabase-js";

export async function isInstallationOwner(client: SupabaseClient, userId: string) {
  const { data, error } = await client.rpc("is_installation_owner", { p_user: userId });
  if (error) throw new Error("Installation owner configuration is unavailable. Apply the latest database migration.");
  return data === true;
}
