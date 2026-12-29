import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { compressCongregationPhoto } from "@/lib/compress-profile-photo";
import { congregationPhotoAdmin, cleanupCongregationPhotos } from "@/lib/congregation-photo-storage";

async function authorize() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Sign in first." }, { status: 401 }) };
  const { data: profile } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active || profile.role !== "admin") return { error: NextResponse.json({ error: "Active elder required." }, { status: 403 }) };
  const admin = congregationPhotoAdmin();
  if (!admin) return { error: NextResponse.json({ error: "Photo storage is not configured." }, { status: 503 }) };
  return { supabase, admin };
}

export async function POST(request: Request) {
  const auth = await authorize();
  if ("error" in auth) return auth.error;
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "Invalid upload." }, { status: 400 }); }
  const file = form.get("photo");
  if (!(file instanceof File) || file.size > 5 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
    return NextResponse.json({ error: "Choose a JPEG, PNG or WebP image up to 5 MB." }, { status: 400 });
  }
  let bytes: Buffer;
  try { bytes = await compressCongregationPhoto(Buffer.from(await file.arrayBuffer())); }
  catch { return NextResponse.json({ error: "Invalid image or image exceeds 40 megapixels." }, { status: 400 }); }
  const path = `logos/v1-${randomUUID()}.webp`;
  const { error: uploadError } = await auth.admin.storage.from("congregation-photos").upload(path, bytes, { contentType: "image/webp", cacheControl: "31536000" });
  if (uploadError) return NextResponse.json({ error: "Could not upload the photo. Check the database migration." }, { status: 500 });
  const { error } = await auth.supabase.rpc("set_congregation_photo", { p_path: path });
  if (error) {
    await auth.admin.storage.from("congregation-photos").remove([path]);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await cleanupCongregationPhotos(auth.admin);
  return NextResponse.json({ path }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  const auth = await authorize();
  if ("error" in auth) return auth.error;
  const { error } = await auth.supabase.rpc("set_congregation_photo", { p_path: null });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await cleanupCongregationPhotos(auth.admin);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
