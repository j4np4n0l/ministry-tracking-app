import { NextResponse } from "next/server";
import { objects, parseWorkbookDate, readWorkbook } from "@/lib/data-migration";
import { migrationOwner, migrationService } from "@/lib/data-migration-server";

export async function POST(request: Request) {
  const owner = await migrationOwner();
  if (!owner) return NextResponse.json({ error: "Installation owner required." }, { status: 403 });
  try {
    const form = await request.formData();
    const file = form.get("file"), action = form.get("action");
    if (!(file instanceof File) || file.size > 12 * 1024 * 1024 || (action !== "preview" && action !== "apply"))
      throw new Error("Choose a template workbook and action.");
    const sheet = readWorkbook(new Uint8Array(await file.arrayBuffer())).get("Visits");
    const rows = objects(sheet);
    if (!rows.length || rows.length > 20000) throw new Error("The Visits sheet must contain 1 to 20,000 rows.");
    const keys = new Set<string>();
    const visits = rows.map((row, index) => {
      const key = row["visit id"], person = row["person id"], date = parseWorkbookDate(row["date visited"] ?? "");
      if (!key || keys.has(key)) throw new Error(`Row ${index + 2}: Visit ID is missing or duplicated.`);
      keys.add(key);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(person ?? ""))
        throw new Error(`Row ${index + 2}: Use the Person ID from a People export.`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)
        throw new Error(`Row ${index + 2}: Invalid Visit date.`);
      return { key, person, date, topic: row.topic || "", bible: row["bible text"] || "",
        remarks: row.remarks || "", publisher: row.publisher || "", partners: row.partners || "" };
    });
    const { data, error } = await migrationService().rpc("import_template_visits", {
      p_actor: owner.userId, p_visits: visits, p_apply: action === "apply",
    });
    if (error) throw new Error(`Visit import failed (${error.code}). Check the latest SQL migration and preview again.`);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Visit import failed." }, { status: 400 });
  }
}
