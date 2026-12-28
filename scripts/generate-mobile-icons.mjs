import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const directory = new URL("../public/mobile/", import.meta.url);
await mkdir(directory, { recursive: true });
const artwork = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#4f46e5"/>
  <g fill="none" stroke="#ffffff" stroke-width="18" stroke-linecap="round" stroke-linejoin="round">
    <path d="M256 174c-37-27-83-32-135-18v170c52-14 98-9 135 18 37-27 83-32 135-18V156c-52-14-98-9-135 18z"/>
    <path d="M256 175v168"/>
  </g>
</svg>`;
for (const [name, size] of [["icon-180",180],["icon-192",192],["icon-512",512],["maskable-512",512]]) {
  await sharp(Buffer.from(artwork)).resize(size, size).png().toFile(fileURLToPath(new URL(name + ".png", directory)));
}
