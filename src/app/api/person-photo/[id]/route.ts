import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const noStore = { "Cache-Control": "private, no-store" };
  if (!user) return new Response(null, { status: 401, headers: noStore });
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return new Response(null, { status: 403, headers: noStore });
  const { data: person } = await supabase.from("contacts").select("image_path").eq("id", id).maybeSingle();
  if (!person?.image_path || new URL(request.url).searchParams.get("v") !== person.image_path) {
    return new Response(null, { status: 404, headers: noStore });
  }
  const { data: photo } = await supabase.storage.from("contact-photos").download(person.image_path);
  if (!photo) return new Response(null, { status: 404, headers: noStore });
  return new Response(await photo.arrayBuffer(), { headers: {
    "Content-Type": photo.type || "application/octet-stream",
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  } });
}
