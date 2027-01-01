import type { MetadataRoute } from "next";
import { congregationPhotoAdmin } from "@/lib/congregation-photo-storage";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let photoPath: string | null = null;
  const admin = congregationPhotoAdmin();
  if (admin) {
    const { data } = await admin.from("congregation_settings").select("photo_path").eq("id", 1).maybeSingle();
    photoPath = data?.photo_path ?? null;
  }
  const icon = (size: number, maskable = false) => photoPath
    ? `/api/congregation-icon?size=${size}&v=${encodeURIComponent(photoPath)}${maskable ? "&maskable=1" : ""}`
    : `/mobile/${maskable ? "maskable-512" : `icon-${size}`}.png`;
  return {
    id: "/", name: "JW Field Ministry", short_name: "JW Field Ministry",
    description: "Congregation field ministry coordination",
    start_url: "/", scope: "/", display: "standalone",
    background_color: "#101827", theme_color: "#4f46e5",
    icons: [
      { src: icon(192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: icon(512), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: icon(512, true), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
