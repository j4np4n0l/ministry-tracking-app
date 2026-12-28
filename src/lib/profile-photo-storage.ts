import type { SupabaseClient } from "@supabase/supabase-js";

export async function cleanupProfilePhotos(admin: SupabaseClient, owner?: string) {
  let query = admin.from("profile_photo_cleanup").select("path").limit(100);
  if (owner) query = query.eq("owner_id", owner);
  const { data: rows, error } = await query;
  if (error || !rows?.length) return;
  const paths = rows.map((row) => row.path as string);
  const { error: removeError } = await admin.storage.from("profile-photos").remove(paths);
  if (!removeError) await admin.from("profile_photo_cleanup").delete().in("path", paths);
}
