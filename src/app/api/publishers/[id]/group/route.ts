import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logOwnerChange, requestApproval } from "@/lib/sensitive-approval";
import { isInstallationOwner } from "@/lib/installation-owner";
import { createClient as createServiceClient } from "@supabase/supabase-js";
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { data: actor } = await supabase.from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
  if (!actor?.is_active || actor.role !== "admin") return NextResponse.json({ error: "Active elder required." }, { status: 403 });
  const { id } = await params;
  if (await isInstallationOwner(supabase, id) && !await isInstallationOwner(supabase, user.id))
    return NextResponse.json({ error: "Only the super admin can manage this account." }, { status: 403 });
  let body: { group_id?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid group." }, { status: 400 }); }
  const groupId = typeof body.group_id === "string" && body.group_id ? body.group_id : null;
  const { data: target } = await supabase.from("profiles").select("id, role, full_name").eq("id", id).maybeSingle();
  if (!target) return NextResponse.json({ error: "Publisher not found." }, { status: 404 });
  if (target.role === "circuit_overseer" && groupId) return NextResponse.json({ error: "Circuit Overseers cannot be added to groups." }, { status: 400 });
  if (groupId) {
    const { data: group } = await supabase.from("groups").select("id").eq("id", groupId).maybeSingle();
    if (!group) return NextResponse.json({ error: "Group not found." }, { status: 400 });
  }
  const pending = await requestApproval(supabase, "publisher.group", id, { group_id: groupId });
  if (pending) return pending;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Server configuration is missing." }, { status: 503 });
  const service = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await service.from("profiles").update({ group_id: groupId }).eq("id", id);
  if (error) return NextResponse.json({ error: "Could not update the group." }, { status: 500 });
  await logOwnerChange(supabase, "changed group", id, target.full_name);
  return NextResponse.json({ ok: true });
}
