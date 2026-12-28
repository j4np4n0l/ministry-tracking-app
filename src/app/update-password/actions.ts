"use server";

import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { isInstallationOwner } from "@/lib/installation-owner";

export async function savePassword(password: string) {
  const { data: { user }, error } = await getCurrentUser();
  if (error || !user) return { error: "Your sign-in session has expired. Request a new link." };
  const client = await createClient();
  const owner = await isInstallationOwner(client, user.id).catch(() => false);
  const minimum = owner ? 8 : 12;
  if (typeof password !== "string" || password.length < minimum) {
    return { error: `Use a password with at least ${minimum} characters.` };
  }
  const { error: updateError } = await client.auth.updateUser({ password });
  return { error: updateError?.message ?? null };
}
