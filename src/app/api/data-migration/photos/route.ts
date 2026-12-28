import { NextResponse } from "next/server";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { migrationOwner, migrationService } from "@/lib/data-migration-server";

export async function GET(request: Request) {
  const elder = await migrationOwner();
  if (!elder) return NextResponse.json({ error: "Installation owner required." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("import");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid import." }, { status: 400 });
  const names: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await elder.client.from("data_import_people").select("image_name")
      .eq("import_id",id).eq("is_new",true).not("image_name","is",null).order("source_key").range(offset,offset+999);
    if (error) return NextResponse.json({ error: "Could not load image matches." }, { status: 503 });
    names.push(...(data ?? []).map((x) => String(x.image_name)));
    if ((data?.length ?? 0) < 1000) break;
  }
  return NextResponse.json({ names }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const elder = await migrationOwner();
  if (!elder) return NextResponse.json({ error: "Installation owner required." }, { status: 403 });
  try {
    const form = await request.formData();
    const file = form.get("file"), id = String(form.get("import") ?? "");
    if (!(file instanceof File) || file.size > 10 * 1024 * 1024 || !/^[0-9a-f-]{36}$/i.test(id))
      throw new Error("Choose a valid image up to 10 MB.");
    const name = file.name.toLowerCase();
    const { data: matches, error } = await elder.client.from("data_import_people").select("contact_id")
      .eq("import_id",id).eq("image_name",name).eq("is_new",true).limit(2);
    if (error || matches?.length !== 1) throw new Error("Image has no unique newly imported Person match.");
    const service = migrationService();
    const contactId = matches[0].contact_id;
    const { data: contact } = await service.from("contacts").select("image_path").eq("id",contactId).maybeSingle();
    if (!contact) throw new Error("This Person no longer exists.");
    if (contact.image_path) return NextResponse.json({ ok: true, skipped: true });
    const input = Buffer.from(await file.arrayBuffer());
    const metadata = await sharp(input, { limitInputPixels: 25000000 }).metadata();
    if (!["jpeg","png","webp"].includes(metadata.format ?? "")) throw new Error("Choose a JPEG, PNG, or WebP image.");
    const image = await sharp(input, { limitInputPixels: 25000000 }).rotate()
      .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    const path = `${elder.userId}/${contactId}/${randomUUID()}.webp`;
    const bucket = service.storage.from("contact-photos");
    const { error: uploadError } = await bucket.upload(path,image,{ contentType: "image/webp", upsert: false });
    if (uploadError) throw new Error("Photo upload failed.");
    const { data: updated, error: updateError } = await service.from("contacts").update({ image_path: path })
      .eq("id",contactId).is("image_path",null).select("id").maybeSingle();
    if (updateError || !updated) { await bucket.remove([path]); throw new Error("Photo could not be linked. No existing photo was replaced."); }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid image." }, { status: 400 });
  }
}
