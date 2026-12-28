import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cleanNotificationStorage, usesNotificationBlob } from "@/lib/notification-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization") ?? "";
  const expected = secret ? `Bearer ${secret}` : "";
  if (!expected || Buffer.byteLength(provided) !== Buffer.byteLength(expected)
    || !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!usesNotificationBlob()) return NextResponse.json({ ok: true });
  try {
    await cleanNotificationStorage();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Notification cleanup failed." }, { status: 503 });
  }
}
