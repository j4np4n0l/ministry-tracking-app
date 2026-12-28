import { NextResponse } from "next/server";
import { parseImport, type ImportSource, type ImportData } from "@/lib/data-migration";
import { migrationOwner, migrationService, previewImport } from "@/lib/data-migration-server";

export async function GET(request: Request) {
  const elder = await migrationOwner();
  if (!elder) return NextResponse.json({ error: "Installation owner required." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid import." }, { status: 400 });
  const { data, error } = await elder.client.from("data_imports").select("payload,status").eq("id",id).maybeSingle();
  if (error || !data || data.status !== "pending") return NextResponse.json({ error: "Import is no longer pending." }, { status: 404 });
  try {
    return NextResponse.json({ preview: await previewImport(elder.client,data.payload as ImportData) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load the import preview." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const elder = await migrationOwner();
  if (!elder) return NextResponse.json({ error: "Installation owner required." }, { status: 403 });
  try {
    const form = await request.formData();
    const file = form.get("file"), source = form.get("source"), action = form.get("action");
    if (!(file instanceof File) || source !== "template" || !["preview","submit"].includes(String(action)))
      return NextResponse.json({ error: "Choose a workbook and import type." }, { status: 400 });
    if (file.size > 12 * 1024 * 1024) throw new Error("Workbook exceeds 12 MB.");
    const kind = source as ImportSource;
    const data = parseImport(new Uint8Array(await file.arrayBuffer()), kind);
    const preview = await previewImport(elder.client, data);
    if (action === "preview") return NextResponse.json({ preview }, { headers: { "Cache-Control": "no-store" } });
    const service = migrationService();
    const { data: id, error } = await service.rpc("submit_data_import", { p_actor: elder.userId, p_source: kind, p_payload: data });
    if (error) throw new Error(error.code === "23505" ? "The one-time import has already been submitted." : `Could not submit import (${error.code}).`);
    const { error: applyError } = await elder.client.rpc("review_data_import", { p_id: id, p_approve: true });
    if (applyError) return NextResponse.json({ error: `Import saved but not applied (${applyError.code}). Retry from Import History.`, id }, { status: 409 });
    return NextResponse.json({ id, preview }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not read workbook." }, { status: 400 });
  }
}
