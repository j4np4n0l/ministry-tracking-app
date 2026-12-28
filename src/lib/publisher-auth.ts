import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from "node:crypto";

export function normalizeLoginName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

export function publisherAuthEmail(loginName: string) {
  if (loginName.includes("@")) return loginName;
  const slug = loginName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9.-]+/g, "-").replace(/^-+|-+$/g, "");
  const suffix = createHash("sha256").update(loginName).digest("hex").slice(0, 10);
  return `publisher.${slug.slice(0, 30) || "user"}.${suffix}@publisher.invalid`;
}

export function publisherPinPassword(pin: string) {
  return `ministry-publisher-pin:${pin}:v1`;
}

export function generatePublisherPin() {
  return randomInt(0, 10_000).toString().padStart(4, "0");
}

function publisherPinEncryptionKey() {
  const encodedKey = process.env.PUBLISHER_PIN_ENCRYPTION_KEY;
  if (!encodedKey || !/^[\da-f]{64}$/i.test(encodedKey)) {
    throw new Error("PUBLISHER_PIN_ENCRYPTION_KEY must be set to a 32-byte hexadecimal key.");
  }
  return Buffer.from(encodedKey, "hex");
}

export function encryptPublisherPin(pin: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", publisherPinEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(pin, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(":");
}

export function decryptPublisherPin(payload: string) {
  const [version, encodedIv, encodedTag, encodedCiphertext] = payload.split(":");
  if (version !== "v1" || !encodedIv || !encodedTag || encodedCiphertext === undefined) {
    throw new Error("Stored publisher PIN has an unsupported format.");
  }
  const decipher = createDecipheriv("aes-256-gcm", publisherPinEncryptionKey(), Buffer.from(encodedIv, "base64url"));
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encodedCiphertext, "base64url")), decipher.final()]).toString("utf8");
}
