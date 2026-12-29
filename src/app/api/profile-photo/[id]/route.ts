import { NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { compressProfilePhoto } from "@/lib/compress-profile-photo";
import { cleanupProfilePhotos } from "@/lib/profile-photo-storage";
import { randomUUID } from "node:crypto";

type Context = { params: Promise<{ id: string }> };
const bucket = "profile-photos";
const noStore = { "Cache-Control": "no-store" };

async function access() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Sign in first." }, { status: 401 }) };
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return { error: NextResponse.json({ error: "Active account required." }, { status: 403 }) };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { error: NextResponse.json({ error: "Photo storage is not configured." }, { status: 503 }) };
  const admin = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return { user, admin };
}

export async function GET(request: Request, { params }: Context) {
  const auth = await access();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return new NextResponse(null, { status: 404 });
  if (auth.user.id === id) await cleanupProfilePhotos(auth.admin, id);
  const { data } = await auth.admin.from("profiles").select("photo_path").eq("id", id).eq("is_active", true).maybeSingle();
  if (!data?.photo_path) return new NextResponse(null, { status: 404, headers: noStore });
  const version = new URL(request.url).searchParams.get("v");
  if (version && version !== data.photo_path) return new NextResponse(null, { status: 404, headers: noStore });
  const { data: photo, error } = await auth.admin.storage.from(bucket).download(data.photo_path);
  if (error || !photo) return new NextResponse(null, { status: 404, headers: noStore });
  return new Response(await photo.arrayBuffer(), { headers: {
    "Content-Type": photo.type || "image/webp",
    "Cache-Control": version ? "private, max-age=31536000, immutable" : "private, no-store",
  } });
}

export async function POST(request: Request, { params }: Context) {
  const auth = await access();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  if (id !== auth.user.id) return NextResponse.json({ error: "You can only edit your own photo." }, { status: 403 });
  if (new URL(request.url).searchParams.get("optimize") === "1") {
    const { data: profile, error: profileError } = await auth.admin.from("profiles").select("photo_path").eq("id", id).single();
    if (profileError) return NextResponse.json({ error: "Could not load your photo." }, { status: 500 });
    const previous = profile.photo_path as string | null;
    if (!previous || /\/v1-[0-9a-f-]+\.webp$/.test(previous)) return NextResponse.json({ path: previous }, { headers: noStore });
    const { data: original, error: downloadError } = await auth.admin.storage.from(bucket).download(previous);
    if (downloadError || !original) return NextResponse.json({ error: "Could not load your photo for compression." }, { status: 500 });
    let compressed: Buffer;
    try { compressed = await compressProfilePhoto(Buffer.from(await original.arrayBuffer())); }
    catch { return NextResponse.json({ error: "Could not compress this photo." }, { status: 400 }); }
    const path = `${id}/v1-${randomUUID()}.webp`;
    const { error: uploadError } = await auth.admin.storage.from(bucket).upload(path, compressed, { contentType: "image/webp", upsert: false });
    if (uploadError) return NextResponse.json({ error: "Could not save the compressed photo." }, { status: 500 });
    const { data: swapped, error: swapError } = await auth.admin.rpc("swap_profile_photo_if_current", { p_user: id, p_expected: previous, p_path: path });
    if (swapError || !swapped) {
      await auth.admin.storage.from(bucket).remove([path]);
      return NextResponse.json({ error: "Photo changed or could not be saved. Refresh and try again." }, { status: 409 });
    }
    await cleanupProfilePhotos(auth.admin, id);
    return NextResponse.json({ path }, { headers: noStore });
  }
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "Invalid upload." }, { status: 400 }); }
  const file = form.get("photo");
  if (!(file instanceof File) || file.size > 5 * 1024 * 1024 || file.size < 12) return NextResponse.json({ error: "Choose an image up to 5 MB." }, { status: 400 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "jpg"
    : bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "png"
    : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "webp" : "";
  if (!ext) return NextResponse.json({ error: "Choose a JPEG, PNG or WebP image." }, { status: 400 });
  let compressed: Buffer;
  try { compressed = await compressProfilePhoto(bytes); }
  catch { return NextResponse.json({ error: "This image could not be processed. Choose a valid image under 40 megapixels." }, { status: 400 }); }
  const path = `${id}/v1-${randomUUID()}.webp`;
  const { error: uploadError } = await auth.admin.storage.from(bucket).upload(path, compressed, { contentType: "image/webp", upsert: false });
  if (uploadError) return NextResponse.json({ error: "Could not upload the photo. Check the database migration." }, { status: 500 });
  const { error: saveError } = await auth.admin.rpc("swap_profile_photo", { p_user: id, p_path: path });
  if (saveError) {
    await auth.admin.storage.from(bucket).remove([path]);
    return NextResponse.json({ error: "Could not save the photo." }, { status: 500 });
  }
  await cleanupProfilePhotos(auth.admin);
  return NextResponse.json({ path }, { headers: noStore });
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await access();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  if (id !== auth.user.id) return NextResponse.json({ error: "You can only edit your own photo." }, { status: 403 });
  const { error } = await auth.admin.rpc("swap_profile_photo", { p_user: id, p_path: null });
  if (error) return NextResponse.json({ error: "Could not remove the photo." }, { status: 500 });
  await cleanupProfilePhotos(auth.admin, id);
  return NextResponse.json({ ok: true }, { headers: noStore });
}
