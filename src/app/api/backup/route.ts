import { NextResponse } from "next/server";
import { migrationOwner, migrationService } from "@/lib/data-migration-server";
import { backupBuckets, backupTables } from "@/lib/backup-tables";

export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  if (!await migrationOwner()) return reply({ error: "Installation owner required." }, 403);
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind");
  const page = Number(params.get("page") ?? "0");
  if (!Number.isSafeInteger(page) || page < 0 || page > 100000) return reply({ error: "Invalid page." }, 400);
  let step = "server configuration";
  try {
    const admin = migrationService();
    if (kind === "table") {
      const table = params.get("name") ?? "";
      if (!Object.hasOwn(backupTables, table)) return reply({ error: "Unknown table." }, 400);
      step = `table ${table}`;
      let query = admin.from(table).select("*");
      for (const key of backupTables[table]) query = query.order(key);
      const { data, error } = await query.range(page * 500, page * 500 + 499);
      if (error) throw error;
      return reply({ rows: data ?? [], more: data?.length === 500 });
    }
    if (kind === "users") {
      step = "Auth accounts";
      const { data, error } = await admin.auth.admin.listUsers({ page: page + 1, perPage: 500 });
      if (error) throw error;
      const rows = data.users.map(({ id, email, phone, created_at, updated_at, email_confirmed_at, last_sign_in_at }) => ({ id, email, phone, created_at, updated_at, email_confirmed_at, last_sign_in_at }));
      return reply({ rows, more: rows.length === 500 });
    }
    const bucket = params.get("bucket") ?? "";
    if (!backupBuckets.includes(bucket)) return reply({ error: "Unknown bucket." }, 400);
    step = `photo storage ${bucket}`;
    if (kind === "list-flat") {
      const cursor = params.get("cursor") ?? undefined;
      if (cursor && cursor.length > 4096) return reply({ error: "Invalid cursor." }, 400);
      const { data, error } = await admin.storage.from(bucket).listV2({ limit: 1000, with_delimiter: false, cursor });
      if (error) throw error;
      if (data.hasNext && !data.nextCursor) throw new Error("Invalid storage pagination");
      return reply({ paths: data.objects.map(object => object.name), nextCursor: data.hasNext ? data.nextCursor : null });
    }
    const path = params.get("path") ?? "";
    if (path.includes("..") || path.startsWith("/") || path.length > 1024) return reply({ error: "Invalid path." }, 400);
    if (kind === "list") {
      const { data, error } = await admin.storage.from(bucket).list(path, { limit: 100, offset: page * 100, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      return reply({ rows: (data ?? []).map(({ name, id }) => ({ name, folder: !id })), more: data?.length === 100 });
    }
    if (kind === "sign" && path) {
      const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, 60);
      if (error) throw error;
      return reply({ url: data.signedUrl });
    }
    return reply({ error: "Invalid request." }, 400);
  } catch (cause) {
    const code = typeof cause === "object" && cause !== null && "code" in cause ? String(cause.code) : "";
    return reply({ error: code === "42501"
      ? `Backup cannot read ${step}. Apply the backup read-permissions migration in Supabase.`
      : `Backup could not read ${step}. Check the database migration or storage configuration.` }, 500);
  }
}

export async function POST(request: Request) {
  if (!await migrationOwner()) return reply({ error: "Installation owner required." }, 403);
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return reply({ error: "Invalid origin." }, 403);
  try {
    const body = await request.json() as { bucket?: unknown; paths?: unknown };
    if (typeof body.bucket !== "string" || !backupBuckets.includes(body.bucket) || !Array.isArray(body.paths)
      || !body.paths.length || body.paths.length > 100 || body.paths.some(path => typeof path !== "string" || !path || path.length > 1024 || path.includes("..") || path.startsWith("/"))) {
      return reply({ error: "Invalid photo paths." }, 400);
    }
    const { data, error } = await migrationService().storage.from(body.bucket).createSignedUrls(body.paths as string[], 300);
    if (error || !data || data.some(item => item.error || !item.signedUrl)) throw new Error("Signing failed");
    const urls = new Map(data.map(item => [item.path, item.signedUrl]));
    const ordered = (body.paths as string[]).map(path => urls.get(path));
    if (ordered.some(url => !url)) throw new Error("Missing signed URL");
    return reply({ urls: ordered });
  } catch {
    return reply({ error: "Could not prepare photo downloads." }, 500);
  }
}
