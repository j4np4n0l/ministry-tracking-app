import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { congregationPhotoAdmin } from "@/lib/congregation-photo-storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const version = params.get("v");
  const requestedSize = params.get("size");
  const size = requestedSize === "logo" ? 256
    : requestedSize === "180" ? 180
    : requestedSize === "192" ? 192
    : requestedSize === "512" ? 512 : 64;
  const maskable = params.get("maskable") === "1";
  const admin = congregationPhotoAdmin();
  if (admin) {
    const { data, error } = await admin.from("congregation_settings").select("photo_path").eq("id", 1).maybeSingle();
    if (error) console.error("Congregation icon settings unavailable:", error.code);
    if (data?.photo_path) {
      const { data: photo } = await admin.storage.from("congregation-photos").download(data.photo_path);
      if (photo) {
        try {
          const innerSize = maskable ? Math.round(size * 0.72) : size;
          const image = await sharp(Buffer.from(await photo.arrayBuffer()))
            .resize(innerSize, innerSize, { fit: "contain", background: "white" })
            .flatten({ background: "white" }).png().toBuffer();
          const png = maskable
            ? await sharp({ create: { width: size, height: size, channels: 4, background: "white" } })
              .composite([{ input: image, gravity: "centre" }]).png().toBuffer()
            : image;
          return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": version === data.photo_path ? "public, max-age=31536000, immutable" : version ? "no-store" : "public, max-age=60, stale-while-revalidate=300" } });
        } catch { /* Use the default icon. */ }
      }
    }
  }
  const fallback = await readFile(join(process.cwd(), "public", "default-favicon.ico"));
  return new Response(new Uint8Array(fallback), { headers: { "Content-Type": "image/x-icon", "Cache-Control": "no-store" } });
}
