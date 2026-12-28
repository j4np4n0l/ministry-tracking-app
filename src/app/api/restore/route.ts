import { NextResponse } from "next/server";
import { migrationOwner, migrationService } from "@/lib/data-migration-server";
import { isRestoreBucket, isRestoreTable } from "@/lib/restore-tables";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (!await migrationOwner()) return reply({ error: "Installation owner required." }, 403);
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply({ error: "Invalid origin." }, 403);
  try {
    const text = await request.text();
    if (text.length > 1_000_000) return reply({ error: "Restore batch is too large." }, 413);
    const body = JSON.parse(text);
    const admin = migrationService();
    if (body.action === "photo") {
      if (typeof body.bucket !== "string" || !isRestoreBucket(body.bucket) || typeof body.path !== "string"
        || !body.path || body.path.length > 1024 || body.path.startsWith("/") || body.path.includes("..") || /[\\\u0000]/.test(body.path)) return reply({ error: "Invalid photo path." }, 400);
      const { data, error } = await admin.storage.from(body.bucket).createSignedUploadUrl(body.path, { upsert: false });
      if (error || !data) return reply({ error: "Could not prepare photo upload." }, 500);
      return reply({ token: data.token });
    }
    if (typeof body.table !== "string" || !isRestoreTable(body.table)) return reply({ error: "This table cannot be restored automatically." }, 400);
    const ids = body.action === "preview" ? body.ids : Array.isArray(body.rows) ? body.rows.map((row: { id?: unknown }) => row?.id) : null;
    if (!Array.isArray(ids) || !ids.length || ids.length > 50 || ids.some(id => typeof id !== "string" || !uuid.test(id))) return reply({ error: "Invalid record IDs." }, 400);
    if (body.action === "preview") {
      const { data, error } = await admin.from(body.table).select("id").in("id", ids);
      if (error) throw error;
      return reply({ existing: (data ?? []).map(row => row.id) });
    }
    if (body.action !== "write" || !["skip", "update"].includes(body.mode)) return reply({ error: "Invalid restore action." }, 400);
    const { data, error } = await admin.from(body.table).upsert(body.rows, { onConflict: "id", ignoreDuplicates: body.mode === "skip" }).select("id");
    if (error) return reply({ error: `Could not restore ${body.table} (${error.code || "database error"}). Check related records.` }, 409);
    return reply({ written: (data ?? []).length, skipped: ids.length - (data ?? []).length });
  } catch {
    return reply({ error: "Restore request failed." }, 500);
  }
}
