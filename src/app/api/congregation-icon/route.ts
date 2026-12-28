import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { congregationPhotoAdmin } from "@/lib/congregation-photo-storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = congregationPhotoAdmin();
  if (admin) {
    const { data, error } = await admin.from("congregation_settings").select("photo_path").eq("id", 1).maybeSingle();
    if (error) console.error("Congregation icon settings unavailable:", error.code);
    if (data?.photo_path) {
      const { data: photo } = await admin.storage.from("congregation-photos").download(data.photo_path);
      if (photo) {
        try {
          const png = await sharp(Buffer.from(await photo.arrayBuffer())).resize(64, 64, { fit: "contain" }).png().toBuffer();
          return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
        } catch { /* Use the default icon. */ }
      }
    }
  }
  const fallback = await readFile(join(process.cwd(), "public", "default-favicon.ico"));
  return new Response(new Uint8Array(fallback), { headers: { "Content-Type": "image/x-icon", "Cache-Control": "no-store" } });
}
