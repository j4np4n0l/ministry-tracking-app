import { createClient as createServiceClient } from "@supabase/supabase-js";

export function congregationPhotoAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function cleanupCongregationPhotos(admin: NonNullable<ReturnType<typeof congregationPhotoAdmin>>) {
  const { data, error } = await admin.from("congregation_photo_cleanup").select("path").limit(100);
  if (error || !data?.length) return;
  const paths = data.map((row) => row.path as string);
  const { error: removalError } = await admin.storage.from("congregation-photos").remove(paths);
  if (!removalError) await admin.from("congregation_photo_cleanup").delete().in("path", paths);
}
