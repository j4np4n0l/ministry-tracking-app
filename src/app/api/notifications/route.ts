import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { collectNotifications, updateNotificationStore } from "@/lib/notification-storage";

async function session() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const { data: profile } = await client.from("profiles").select("role,is_active").eq("id", user.id).maybeSingle();
  return profile?.is_active ? { client, id: user.id, role: String(profile.role) } : null;
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const url = new URL(origin);
    const host = request.headers.get("host");
    const protocol = process.env.VERCEL === "1" ? "https:" : new URL(request.url).protocol;
    const site = request.headers.get("sec-fetch-site");
    return Boolean(host && url.host === host && url.protocol === protocol && (!site || site === "same-origin"));
  } catch {
    return false;
  }
}
export async function GET() {
  const user = await session();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  try {
    const incoming = await collectNotifications(user.client, user.id, user.role);
    const items = await updateNotificationStore(user.id, incoming);
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not access app notification storage." }, { status: 503 });
  }
}
export async function PATCH(request: Request) {
  const user = await session();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  // Same-origin requests only, since this changes private read state.
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin. Refresh the page and try again." }, { status: 403 });
  try {
    const body = await request.json() as { id?: unknown };
    if (typeof body.id !== "string" || body.id.length > 200) return NextResponse.json({ error: "Invalid notification." }, { status: 400 });
    const items = await updateNotificationStore(user.id, [], body.id);
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Notification read update failed", error instanceof Error ? error.name : "Unknown error");
    return NextResponse.json({ error: "Could not update notifications." }, { status: 503 });
  }
}
