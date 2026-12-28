import { isInstallationOwner } from "@/lib/installation-owner";
import { cleanupProfilePhotos } from "@/lib/profile-photo-storage";
import { isAccountRole } from "@/lib/account-roles";
import { approvedRequester, logOwnerChange, requestApproval } from "@/lib/sensitive-approval";
import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { normalizeLoginName, publisherAuthEmail } from "@/lib/publisher-auth";
import { validLoginName } from "@/lib/login-name";
import { collectPages } from "@/lib/supabase/collect-pages";

type RouteContext = { params: Promise<{ id: string }> };

function nameKey(name: string) {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

function getAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  return createSupabaseClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to edit a publisher." }, { status: 401 });
  const { data: actor } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
  if (!actor?.is_active || actor.role !== "admin") return NextResponse.json({ error: "Only active elders can edit publishers." }, { status: 403 });

  const { id } = await params;
  if (await isInstallationOwner(supabase, id) && !await isInstallationOwner(supabase, approvedRequester("publisher.edit", id) ?? user.id)) return NextResponse.json({ error: "Only the super admin can manage this account." }, { status: 403 });
  let body: { first_name?: unknown; last_name?: unknown; login_name?: unknown; group_id?: unknown; role?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Enter valid publisher details." }, { status: 400 }); }
  const firstName = typeof body.first_name === "string" ? body.first_name.trim().replace(/\s+/g, " ") : "";
  const lastName = typeof body.last_name === "string" ? body.last_name.trim().replace(/\s+/g, " ") : "";
  const fullName = `${firstName} ${lastName}`.trim();
  const groupId = typeof body.group_id === "string" && body.group_id ? body.group_id : null;
  if (!firstName || !lastName || firstName.length > 80 || lastName.length > 80) return NextResponse.json({ error: "Enter a first and last name (80 characters max each)." }, { status: 400 });

  let existingProfiles: { id: string; full_name: string; login_name: string | null }[];
  try {
    ({ data: existingProfiles } = await collectPages((from, to) => supabase.from("profiles")
      .select("id,full_name,login_name").order("id").range(from, to)));
  } catch { return NextResponse.json({ error: "Could not check for duplicate publisher names." }, { status: 500 }); }
  if ((existingProfiles ?? []).some((profile) => profile.id !== id && profile.full_name && nameKey(profile.full_name) === nameKey(fullName))) {
    return NextResponse.json({ error: "Another publisher already has this first and last name." }, { status: 409 });
  }
  if (groupId) {
    const { data: group, error: groupError } = await supabase.from("groups").select("id").eq("id", groupId).maybeSingle();
    if (groupError || !group) return NextResponse.json({ error: "Choose a valid group." }, { status: 400 });
  }

  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ error: "Publisher editing needs the server-side Supabase secret configured." }, { status: 503 });
  const { data: publisher, error: lookupError } = await admin.from("profiles").select("id, full_name, login_name, role").eq("id", id).maybeSingle();
  if (lookupError) return NextResponse.json({ error: "Could not load this publisher account." }, { status: 500 });
  if (!publisher || !isAccountRole(publisher.role)) return NextResponse.json({ error: "Publisher not found." }, { status: 404 });
  if (body.role != null && !isAccountRole(body.role)) return NextResponse.json({ error: "Choose a valid account type." }, { status: 400 });
  const nextRole = isAccountRole(body.role) ? body.role : publisher.role;
  if (publisher.role === "admin" && nextRole !== publisher.role && !await isInstallationOwner(supabase, approvedRequester("publisher.edit", id) ?? user.id)) return NextResponse.json({ error: "Only the installation owner can remove an elder role." }, { status: 403 });
  if (nextRole === "circuit_overseer" && groupId) return NextResponse.json({ error: "Circuit Overseers cannot be added to a group." }, { status: 400 });
  const { data: authResult, error: authLookupError } = await admin.auth.admin.getUserById(id);
  const currentAuthEmail = authResult.user?.email?.toLowerCase() ?? "";
  if (authLookupError || !currentAuthEmail) return NextResponse.json({ error: "Could not load the publisher’s sign-in account." }, { status: 500 });

  const requestedLogin = typeof body.login_name === "string" ? normalizeLoginName(body.login_name) : "";
  const loginName = requestedLogin || normalizeLoginName(publisher.login_name ||
    (currentAuthEmail.startsWith("publisher.") && currentAuthEmail.endsWith("@publisher.invalid") ? firstName : currentAuthEmail));
  if (!validLoginName(loginName)) return NextResponse.json({ error: "Enter a valid login name (2–160 characters)." }, { status: 400 });

  const duplicateLogin = (existingProfiles ?? []).find((profile) => profile.id !== id && profile.login_name?.toLocaleLowerCase("en-US") === loginName);
  if (duplicateLogin) return NextResponse.json({ error: "That email or first-name login is already used by another publisher." }, { status: 409 });

  const pending = await requestApproval(supabase, "publisher.edit", id, { first_name: firstName, last_name: lastName, login_name: loginName, group_id: groupId, role: nextRole });
  if (pending) return pending;
  const nextAuthEmail = publisherAuthEmail(loginName);
  const { error: authUpdateError } = await admin.auth.admin.updateUserById(id, {
    email: nextAuthEmail,
    email_confirm: true,
    user_metadata: { full_name: fullName, role: nextRole },
  });
  if (authUpdateError) return NextResponse.json({ error: "Could not update the publisher’s sign-in account. The email may already be in use." }, { status: 409 });

  const { error: profileUpdateError } = await admin.from("profiles").update({ full_name: fullName, first_name: firstName, last_name: lastName, login_name: loginName, group_id: groupId, role: nextRole }).eq("id", id);
  if (profileUpdateError) {
    await admin.auth.admin.updateUserById(id, { email: currentAuthEmail, email_confirm: true, user_metadata: { full_name: publisher.full_name, role: publisher.role } });
    if (profileUpdateError.message.includes("Only two Circuit Overseer accounts")) return NextResponse.json({ error: profileUpdateError.message }, { status: 409 });
    console.error("Publisher profile update failed", { code: profileUpdateError.code, message: profileUpdateError.message });
    return NextResponse.json({ error: "Could not save the publisher profile. The sign-in email was restored." }, { status: 500 });
  }
  await logOwnerChange(supabase, "updated", id, fullName);
  return NextResponse.json({ publisher: { id, full_name: fullName, login_name: loginName, group_id: groupId } });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to delete a publisher." }, { status: 401 });

  const { data: actor } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
  if (!actor?.is_active || actor.role !== "admin") return NextResponse.json({ error: "Only active elders can delete publishers." }, { status: 403 });

  const { id } = await params;
  if (await isInstallationOwner(supabase, id) && !await isInstallationOwner(supabase, user.id)) return NextResponse.json({ error: "Only the super admin can manage this account." }, { status: 403 });
  if (id === user.id) return NextResponse.json({ error: "You cannot delete your own elder account here." }, { status: 403 });
  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ error: "Publisher deletion needs the server-side Supabase secret configured." }, { status: 503 });
  const { data: publisher, error: lookupError } = await admin.from("profiles").select("id, full_name, role").eq("id", id).maybeSingle();
  if (lookupError) return NextResponse.json({ error: "Could not load this publisher account." }, { status: 500 });
  if (!publisher) return NextResponse.json({ error: "Publisher not found." }, { status: 404 });
  if (!isAccountRole(publisher.role)) return NextResponse.json({ error: "This account cannot be deleted as a publisher." }, { status: 403 });

  const pending = await requestApproval(supabase, "publisher.delete", id);
  if (pending) return pending;
  const { error: deleteError } = await admin.auth.admin.deleteUser(id);
  if (deleteError) {
    console.error("Publisher account deletion failed", { code: deleteError.code, message: deleteError.message });
    return NextResponse.json({ error: `Could not delete this publisher account (${deleteError.message}).` }, { status: 500 });
  }
  await cleanupProfilePhotos(admin, id);
  await logOwnerChange(supabase, "deleted", id, publisher.full_name);
  return NextResponse.json({ ok: true, full_name: publisher.full_name });
}
