import writeExcelFile from "write-excel-file/node";
import { NextResponse } from "next/server";
import { allRows, migrationOwner } from "@/lib/data-migration-server";

export async function GET(request: Request) {
  const elder = await migrationOwner();
  if (!elder) return NextResponse.json({ error: "Installation owner required." }, { status: 403 });
  const template = new URL(request.url).searchParams.get("template") === "1";
  const kind = new URL(request.url).searchParams.get("kind") ?? "all";
  if (!["all", "people", "visits", "publishers"].includes(kind)) return NextResponse.json({ error: "Invalid export type." }, { status: 400 });
  try {
    const peopleHeader = ["Person ID","Name","Date Recorded","City","Address","Latitude","Longitude","Bible Study","Publisher","Image","Age Range","Province"];
    const visitHeader = ["Visit ID","Person ID","Date Visited","Topic","Bible Text","Remarks","Publisher","Partners"];
    const people: (string | number | boolean | null)[][] = [peopleHeader];
    const visits: (string | number | boolean | null)[][] = [visitHeader];
    const publishers: (string | number | boolean | null)[][] = [["Publisher","Group","Account Type"]];
    if (!template) {
      const [c, v, p, participants, groups] = await Promise.all([
        allRows(elder.client,"contacts","id,contact_name,date_recorded,city,address,age,age_range,province,latitude,longitude,bible_study,assigned_publisher_id,image_path,is_archived"),
        allRows(elder.client,"visits","id,contact_id,date_visited,topic,bible_text,remarks,assigned_publisher_id"),
        allRows(elder.client,"profiles","id,full_name,group_id,role,is_active"),
        allRows(elder.client,"visit_participants","id,visit_id,publisher_id,participant_name"),
        allRows(elder.client,"groups","id,name"),
      ]);
      const names = new Map(p.map((x) => [String(x.id), String(x.full_name)]));
      const groupNames = new Map(groups.map((x) => [String(x.id), String(x.name)]));
      const active = c.filter((x) => !x.is_archived);
      const ids = new Set(active.map((x) => x.id));
      for (const x of active) people.push([String(x.id),String(x.contact_name),String(x.date_recorded ?? ""),String(x.city ?? ""),String(x.address ?? ""),
        x.latitude as number | null,x.longitude as number | null,Boolean(x.bible_study),names.get(String(x.assigned_publisher_id)) ?? "",String(x.image_path ?? ""),
        (x.age_range as string | null) ?? (x.age as number | null),String(x.province ?? "")]);
      const partners = new Map<string,string[]>();
      for (const x of participants) {
        const name = names.get(String(x.publisher_id)) ?? String(x.participant_name ?? "");
        const list = partners.get(String(x.visit_id)) ?? []; if (name) list.push(name); partners.set(String(x.visit_id),list);
      }
      for (const x of v) if (ids.has(x.contact_id)) {
        const assigned = names.get(String(x.assigned_publisher_id)) ?? "";
        visits.push([String(x.id),String(x.contact_id),String(x.date_visited),String(x.topic ?? ""),String(x.bible_text ?? ""),
          String(x.remarks ?? ""),assigned,(partners.get(String(x.id)) ?? []).filter((n) => n !== assigned).join("; ")]);
      }
      const roleNames: Record<string, string> = { publisher: "Publisher", admin: "Elder", ministerial_servant: "Ministerial Servant", circuit_overseer: "Circuit Overseer" };
      for (const x of p) if (x.is_active) publishers.push([String(x.full_name),groupNames.get(String(x.group_id)) ?? "",roleNames[String(x.role)] ?? "Publisher"]);
    }
    const examples: (string | number | boolean | null)[][] = [
      ["EXAMPLES ONLY — Copy values into the matching sheets. This sheet is not imported."],
      ["People", ...peopleHeader],
      ["Example","P-001","Sample Person","2026-12-01","Makati","Sample Street",14.55,121.02,true,"Alex Sample","","30-39",""],
      ["Visits", ...visitHeader],
      ["Example","V-001","P-001","2026-12-02","Hope","John 3:16","Sample visit notes","Alex Sample","Taylor Sample; Morgan Sample"],
      ["Publishers","Publisher","Group","Account Type"],
      ["Example","Alex Sample","Group 1","Elder"],
      ["Example","Taylor Sample","Group 2","Ministerial Servant"],
      ["Example","Morgan Sample","Group 2","Publisher"],
      ["Example","Casey Sample","","Circuit Overseer"],
      ["Use existing group names exactly. Circuit Overseers have no group."],
      ["Use unique Person ID and Visit ID values. Visit Person ID must match a People row."],
      ["Age Range","18 and below / 19-29 / 30-39 / 40-49 / 50-59 / 60-69 / 70 and above"],
      ["City","Makati / Pasig / Pateros / Taguig"],
    ];
    const buffer = await writeExcelFile([...(kind === "all" || kind === "people" ? [{ sheet: "People", data: people }] : []),
      ...(kind === "all" || kind === "visits" ? [{ sheet: "Visits", data: visits }] : []),
      ...(kind === "all" || kind === "publishers" ? [{ sheet: "Publishers", data: publishers }] : []),
      ...(template ? [{ sheet: "Examples", data: examples }] : [])]).toBuffer();
    return new Response(new Uint8Array(buffer), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${template ? "ministry-import-template" : "ministry-export"}-${kind}.xlsx"`, "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not export the workbook." }, { status: 500 });
  }
}
