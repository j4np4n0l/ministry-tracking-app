import { isInstallationOwner } from "@/lib/installation-owner";
import { isAccountRole } from "@/lib/account-roles";
import { approvedRequester, logOwnerChange, requestApproval } from "@/lib/sensitive-approval";
import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { encryptPublisherPin, generatePublisherPin, normalizeLoginName, publisherAuthEmail, publisherPinPassword } from "@/lib/publisher-auth";
import { suggestLoginName, validLoginName } from "@/lib/login-name";
import { collectPages } from "@/lib/supabase/collect-pages";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Sign in to create an account." }, { status: 401 });

  const { data: currentProfile } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
  if (!currentProfile?.is_active || currentProfile.role !== "admin") return NextResponse.json({ error: "Only active elders can create accounts." }, { status: 403 });

  let body: { first_name?: unknown; last_name?: unknown; email?: unknown; login_name?: unknown; group_id?: unknown; role?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Enter a valid account form." }, { status: 400 }); }

  const firstName = typeof body.first_name === "string" ? body.first_name.trim().replace(/\s+/g, " ") : "";
  const lastName = typeof body.last_name === "string" ? body.last_name.trim().replace(/\s+/g, " ") : "";
  const fullName = `${firstName} ${lastName}`.trim();
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const groupId = typeof body.group_id === "string" && body.group_id ? body.group_id : null;
  if (body.role != null && !isAccountRole(body.role)) return NextResponse.json({ error: "Choose a valid account type." }, { status: 400 });
  const requestedRole = isAccountRole(body.role) ? body.role : "publisher";
  if (requestedRole === "circuit_overseer" && groupId) return NextResponse.json({ error: "Circuit Overseers cannot be added to a group." }, { status: 400 });
  if (!firstName || !lastName || firstName.length > 80 || lastName.length > 80) return NextResponse.json({ error: "Enter the publisher’s first and last name (80 characters max each)." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address, or leave it blank." }, { status: 400 });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return NextResponse.json({ error: "Account creation needs a server-side Supabase secret configured in the app environment." }, { status: 503 });
  const admin = createSupabaseClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });

  if (requestedRole === "circuit_overseer") {
    const { count, error: countError } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "circuit_overseer");
    if (countError) return NextResponse.json({ error: "Could not check Circuit Overseer accounts." }, { status: 503 });
    if ((count ?? 0) >= 2) return NextResponse.json({ error: "Only two Circuit Overseer accounts are allowed." }, { status: 409 });
  }

  let existingProfiles: { full_name: string; login_name: string | null }[];
  try {
    ({ data: existingProfiles } = await collectPages((from, to) => supabase.from("profiles")
      .select("id,full_name,login_name").order("id").range(from, to)));
  } catch { return NextResponse.json({ error: "Could not check the existing publisher names." }, { status: 500 }); }
  const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
  const normalizedName = nameKey(fullName);
  if ((existingProfiles ?? []).some((profile) => profile.full_name && nameKey(profile.full_name) === normalizedName)) {
    return NextResponse.json({ error: "A publisher with this first and last name already exists." }, { status: 409 });
  }

  const customLogin = typeof body.login_name === "string" ? normalizeLoginName(body.login_name) : "";
  const taken = new Set(existingProfiles.map((p) => normalizeLoginName(p.login_name ?? "")).filter(Boolean));
  const loginName = customLogin || (email ? email : suggestLoginName(firstName, lastName, "", taken));
  if (!validLoginName(loginName)) return NextResponse.json({ error: "Enter a valid login name (2–160 characters)." }, { status: 400 });
  const existingLogin = (existingProfiles ?? []).find((profile) => profile.login_name?.toLocaleLowerCase("en-US") === loginName);
  if (existingLogin) return NextResponse.json({ error: "That login name is already in use. Choose another login name." }, { status: 409 });

  if (groupId) {
    const { data: group, error: groupError } = await supabase.from("groups").select("id").eq("id", groupId).maybeSingle();
    if (groupError) return NextResponse.json({ error: "Could not verify the selected group. Refresh and try again." }, { status: 503 });
    if (!group) return NextResponse.json({ error: "Choose a valid group." }, { status: 400 });
  }

  const pending = await requestApproval(supabase, "publisher.create", null, { first_name: firstName, last_name: lastName, email, login_name: loginName, group_id: groupId, role: requestedRole });
  if (pending) return pending;

  const pin = generatePublisherPin();
  let encryptedPin: string;
  try {
    encryptedPin = encryptPublisherPin(pin);
  } catch {
    return NextResponse.json({ error: "PIN encryption is not configured. Set the server-only PUBLISHER_PIN_ENCRYPTION_KEY and restart the app." }, { status: 503 });
  }
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: publisherAuthEmail(loginName),
    email_confirm: true,
    password: publisherPinPassword(pin),
    user_metadata: { full_name: fullName, role: requestedRole },
  });
  if (createError || !created.user) return NextResponse.json({ error: "Could not create the account. Check that the email or login name is not already in use." }, { status: 400 });

  const { error: profileError } = await admin.from("profiles").upsert({
    id: created.user.id,
    full_name: fullName,
    first_name: firstName,
    last_name: lastName,
    login_name: loginName,
    contact_email: email || null,
    role: requestedRole,
    group_id: groupId,
    is_active: true,
    pin_encrypted: encryptedPin,
  }, { onConflict: "id" });
  if (profileError) {
    console.error("Publisher profile insert failed", { code: profileError.code, message: profileError.message });
    const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
    if (profileError.message.includes("Only two Circuit Overseer accounts") && !cleanupError) return NextResponse.json({ error: profileError.message }, { status: 409 });
    const cause = profileError.code ? `${profileError.code}: ${profileError.message}` : profileError.message;
    return NextResponse.json({
      error: cleanupError
        ? `The publisher profile could not be saved (${cause}), and Supabase could not remove the temporary sign-in account. Contact an elder before retrying.`
        : `The publisher profile could not be saved (${cause}). The temporary sign-in account was removed.`,
    }, { status: 500 });
  }

  await logOwnerChange(supabase, "created", created.user.id, fullName);
  return NextResponse.json({ publisher: { id: created.user.id, full_name: fullName, group_id: groupId, role: requestedRole }, login_name: loginName, ...(await isInstallationOwner(supabase, user.id) || approvedRequester("publisher.create", null) ? { pin } : {}) }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
