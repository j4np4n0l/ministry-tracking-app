import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runApprovedChange } from "@/lib/sensitive-approval";
import { POST as createPublisher } from "@/app/api/publishers/route";
import { PATCH as editPublisher, DELETE as deletePublisher } from "@/app/api/publishers/[id]/route";
import { POST as resetPin } from "@/app/api/publishers/[id]/pin/route";
import { PATCH as assignGroup } from "@/app/api/publishers/[id]/group/route";
type Change = { requested_by: string | null; action: "publisher.create" | "publisher.edit" | "publisher.delete" | "publisher.pin" | "publisher.group"; target_id: string | null; payload: Record<string, unknown> };
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  let decision: unknown;
  try { decision = (await request.json()).decision; } catch { return NextResponse.json({ error: "Invalid decision." }, { status: 400 }); }
  if (decision !== "approve" && decision !== "reject") return NextResponse.json({ error: "Invalid decision." }, { status: 400 });
  const { id } = await params;
  const { data, error } = await supabase.rpc("claim_sensitive_change", { p_id: id, p_decision: decision });
  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  const change = (Array.isArray(data) ? data[0] : data) as Change;
  if (decision === "reject") return NextResponse.json({ ok: true });
  if (!change?.requested_by) {
    await supabase.rpc("finish_sensitive_change", { p_id: id, p_success: false });
    return NextResponse.json({ error: "The requester is no longer available." }, { status: 409 });
  }
  const target = change.target_id;
  const context = { params: Promise.resolve({ id: target ?? "" }) };
  const actionRequest = new Request(request.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change.payload ?? {}) });
  try {
    const response = await runApprovedChange({ action: change.action, target, requester: change.requested_by }, async () => {
      switch (change.action) {
        case "publisher.create": return createPublisher(actionRequest);
        case "publisher.edit": return editPublisher(actionRequest, context);
        case "publisher.delete": return deletePublisher(actionRequest, context);
        case "publisher.pin": return resetPin(actionRequest, context);
        case "publisher.group": return assignGroup(actionRequest, context);
        default: return NextResponse.json({ error: "Unknown action." }, { status: 400 });
      }
    });
    const result = await response.json();
    const success = response.ok && response.status !== 202;
    const { error: finishError } = await supabase.rpc("finish_sensitive_change", { p_id: id, p_success: success });
    if (finishError) return NextResponse.json({ error: "Check the record before retrying. Approval status could not be saved." }, { status: 500 });
    return NextResponse.json(success ? { ok: true, pin: result.pin, login_name: result.pin ? result.login_name : undefined } : { error: result.error ?? "The change could not be applied." }, { status: success ? 200 : response.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    await supabase.rpc("finish_sensitive_change", { p_id: id, p_success: false });
    return NextResponse.json({ error: "Could not apply the change. Check the record before retrying." }, { status: 500 });
  }
}
