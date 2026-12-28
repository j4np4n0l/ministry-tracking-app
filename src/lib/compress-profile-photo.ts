import sharp from "sharp";

export async function compressProfilePhoto(bytes: Buffer) {
  return sharp(bytes, { limitInputPixels: 40_000_000, failOn: "error" })
    .rotate()
    .resize(512, 512, { fit: "cover", position: "centre", withoutEnlargement: true })
    .webp({ quality: 80, effort: 5 })
    .toBuffer();
}

export async function compressCongregationPhoto(bytes: Buffer) {
  return sharp(bytes, { limitInputPixels: 40_000_000, failOn: "error" })
    .rotate()
    .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 82, effort: 5 })
    .toBuffer();
}
