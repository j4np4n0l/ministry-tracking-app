import { isInstallationOwner } from "@/lib/installation-owner";
import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { decryptPublisherPin, encryptPublisherPin, generatePublisherPin, publisherPinPassword } from "@/lib/publisher-auth";

type RouteContext = { params: Promise<{ id: string }> };

async function getAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  return createSupabaseClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
}

export async function GET(_request: Request, { params }: RouteContext) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to view a PIN." }, { status: 401 });
  const { data: viewer } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
  if (!viewer?.is_active) return NextResponse.json({ error: "Only active accounts can view PINs." }, { status: 403 });

  const { id } = await params;
  if (user.id !== id && !(viewer.role === "admin" && await isInstallationOwner(supabase, user.id))) return NextResponse.json({ error: "You can only view your own PIN." }, { status: 403 });
  const admin = await getAdminClient();
  if (!admin) return NextResponse.json({ error: "PIN viewing needs the server-side Supabase secret configured." }, { status: 503 });
  const { data: publisher, error } = await admin.from("profiles").select("id, login_name, pin_encrypted").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "PIN storage is not ready. Apply the encrypted PIN database migration and refresh the schema." }, { status: 503 });
  if (!publisher) return NextResponse.json({ error: "Publisher not found." }, { status: 404 });
  if (!publisher.pin_encrypted) return NextResponse.json({ error: "No saved PIN is available yet. The super admin can regenerate the PIN to make it viewable." }, { status: 404 });
  try {
    return NextResponse.json({ pin: decryptPublisherPin(publisher.pin_encrypted), login_name: publisher.login_name }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "PIN decryption is unavailable. Check the server-only encryption key configuration." }, { status: 503 });
  }
}

export async function POST(_request: Request, { params }: RouteContext) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to regenerate a PIN." }, { status: 401 });
  const { data: actor } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
  if (!actor?.is_active || actor.role !== "admin") return NextResponse.json({ error: "Only active elders can regenerate PINs." }, { status: 403 });

  const { id } = await params;
  if (await isInstallationOwner(supabase, id) && !await isInstallationOwner(supabase, user.id)) return NextResponse.json({ error: "Only the super admin can regenerate this account's PIN." }, { status: 403 });
  const admin = await getAdminClient();
  if (!admin) return NextResponse.json({ error: "PIN management needs the server-side Supabase secret configured." }, { status: 503 });
  const { data: target, error: targetError } = await admin.from("profiles").select("id, role, full_name, login_name").eq("id", id).maybeSingle();
  if (targetError || !target) return NextResponse.json({ error: "Publisher not found." }, { status: 404 });

  let loginName = target.login_name;
  if (!loginName) {
    const { data: authUser } = await admin.auth.admin.getUserById(id);
    const email = authUser.user?.email?.trim().toLowerCase();
    const firstName = String(target.full_name ?? "publisher").trim().split(/\s+/)[0].toLocaleLowerCase("en-US");
    loginName = email || firstName || "publisher";
    if (!email) {
      const base = loginName;
      let suffix = 2;
      while (true) {
        const { data: existing } = await admin.from("profiles").select("id").eq("login_name", loginName).maybeSingle();
        if (!existing || existing.id === id) break;
        loginName = `${base}${suffix++}`;
      }
    }
  }

  const pin = generatePublisherPin();
  let encryptedPin: string;
  try {
    encryptedPin = encryptPublisherPin(pin);
  } catch {
    return NextResponse.json({ error: "PIN encryption is not configured. Set the server-only PUBLISHER_PIN_ENCRYPTION_KEY and restart the app." }, { status: 503 });
  }
  const { error: authUpdateError } = await admin.auth.admin.updateUserById(id, { password: publisherPinPassword(pin) });
  if (authUpdateError) return NextResponse.json({ error: "Could not regenerate this PIN." }, { status: 500 });

  const { error: profileUpdateError } = await admin.from("profiles").update({ login_name: loginName, pin_encrypted: encryptedPin }).eq("id", id);
  if (profileUpdateError) return NextResponse.json({ error: "The PIN changed, but the encrypted PIN could not be saved. Check the profiles migration, then regenerate it again." }, { status: 500 });
  return NextResponse.json({ ok: true, ...(!await isInstallationOwner(supabase, id) || await isInstallationOwner(supabase, user.id) ? { pin, login_name: loginName } : {}) }, { headers: { "Cache-Control": "no-store" } });
}
