import { AsyncLocalStorage } from "node:async_hooks";
import { NextResponse } from "next/server";
import { isInstallationOwner } from "@/lib/installation-owner";

type Action = "publisher.create" | "publisher.edit" | "publisher.delete" | "publisher.pin" | "publisher.group";
type Approval = { action: Action; target: string | null; requester: string };
const approvalContext = new AsyncLocalStorage<Approval>();

export function runApprovedChange<T>(approval: Approval, work: () => Promise<T>) {
  return approvalContext.run(approval, work);
}

export function approvedRequester(action: Action, target: string | null) {
  const approval = approvalContext.getStore();
  return approval?.action === action && approval.target === target ? approval.requester : null;
}

export async function requestApproval(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  action: Action,
  target: string | null,
  payload: Record<string, unknown> = {},
) {
  if (approvedRequester(action, target)) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (user && await isInstallationOwner(supabase, user.id)) return null;
  const { data, error } = await supabase.rpc("request_sensitive_change", {
    p_action: action, p_target: target, p_payload: payload,
  });
  if (error) {
    console.error("Approval request failed", { code: error.code, message: error.message });
    const message = error.message.includes("Only the super admin") || error.message.includes("Only the installation owner")
      ? "The elder approval rule needs the latest database update (20261231000026). Run it in Supabase SQL Editor."
      : error.message.includes("Active elder required")
        ? "An active elder account is required to submit this request."
        : "Could not submit for approval. Check the approval database migration" + (error.code ? ` (${error.code})` : "") + ".";
    return NextResponse.json({ error: message }, { status: 503 });
  }
  return NextResponse.json({ pending: true, request_id: data }, { status: 202 });
}

export async function logOwnerChange(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  action: "created" | "updated" | "deleted" | "changed group", id: string, name: string,
) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !await isInstallationOwner(supabase, user.id)) return;
    const { error } = await supabase.rpc("log_owner_publisher_change", { p_action: action, p_id: id, p_name: name });
    if (error) console.error("Owner activity log failed", { code: error.code });
  } catch { console.error("Owner activity log unavailable."); }
}
