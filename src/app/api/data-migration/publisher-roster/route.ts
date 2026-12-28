import { NextResponse } from "next/server";
import { objects, readWorkbook, normalizeName } from "@/lib/data-migration";
import { allRows, migrationOwner } from "@/lib/data-migration-server";
import { runApprovedChange } from "@/lib/sensitive-approval";
import { POST as createPublisher } from "@/app/api/publishers/route";
import { isAccountRole, roleFromLabel } from "@/lib/account-roles";

export async function POST(request: Request) {
  const owner = await migrationOwner();
  if (!owner) return NextResponse.json({ error: "Installation owner required." }, { status: 403 });
  try {
    const form = await request.formData();
    const file = form.get("file"), action = form.get("action");
    if (!(file instanceof File) || file.size > 12 * 1024 * 1024 || (action !== "preview" && action !== "create")) {
      return NextResponse.json({ error: "Select the original workbook." }, { status: 400 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (form.get("source") !== "template") throw new Error("Use the publisher template or export.");
    const source = "template";
    const rows = objects(readWorkbook(bytes).get("Publishers"));
    const [profiles, groups] = await Promise.all([
      allRows(owner.client, "profiles", "id,full_name,role,is_active"),
      allRows(owner.client, "groups", "id,name"),
    ]);
    const roster = new Map<string, { name: string; group: string }>();
    for (const row of rows) {
      const name = row.publisher?.trim(), key = normalizeName(name ?? "");
      if (key && !roster.has(key)) roster.set(key, { name, group: row.group?.trim() || "" });
    }
    if (action === "preview") {
      const entries = Array.from(roster.values()).map(({ name, group }) => {
        const matches = profiles.filter((p) => normalizeName(String(p.full_name)) === normalizeName(name));
        const groupMatches = groups.filter((g) => normalizeName(String(g.name)) === normalizeName(group));
        const parts = name.split(/\s+/);
        return { name, group, first: parts.slice(0, -1).join(" "), last: parts.at(-1) ?? "",
          existing: matches.length > 0, groupId: groupMatches.length === 1 ? String(groupMatches[0].id) : null };
      });
      return NextResponse.json({ entries: entries.map((entry) => {
        const row = rows.find((r) => normalizeName(r.publisher ?? "") === normalizeName(entry.name));
        return { ...entry, role: roleFromLabel(row?.["account type"] ?? "") };
      }) }, { headers: { "Cache-Control": "no-store" } });
    }
    const name = String(form.get("name") ?? ""), first = String(form.get("first") ?? "").trim(),
      last = String(form.get("last") ?? "").trim();
    const entry = roster.get(normalizeName(name));
    if (!entry || !first || !last || normalizeName(first + " " + last) !== normalizeName(entry.name)) {
      return NextResponse.json({ error: "First and last names must match the workbook name." }, { status: 400 });
    }
    const matches = profiles.filter((p) => normalizeName(String(p.full_name)) === normalizeName(entry.name));
    if (matches.length) return NextResponse.json({ skipped: true });
    const groupMatches = groups.filter((g) => normalizeName(String(g.name)) === normalizeName(entry.group));
    const groupId = groupMatches.length === 1 ? String(groupMatches[0].id) : null;
    const role = form.get("role");
    if (!isAccountRole(role)) return NextResponse.json({ error: "Choose a valid account type." }, { status: 400 });
    if (source === "template" && entry.group && !groupId) return NextResponse.json({ error: "Group not found. Use an existing group name." }, { status: 400 });
    if (role === "circuit_overseer" && entry.group) return NextResponse.json({ error: "Circuit Overseers cannot belong to a group." }, { status: 400 });
    // Only this owner-verified migration can bypass the normal account approval workflow.
    const response = await runApprovedChange({ action: "publisher.create", target: null, requester: owner.userId }, () =>
      createPublisher(new Request("http://localhost/api/publishers", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ first_name: first, last_name: last, email: String(form.get("email") ?? ""), role, group_id: groupId }),
      })));
    const result = await response.json() as { error?: string; login_name?: string; pin?: string };
    if (!response.ok) return NextResponse.json({ error: result.error ?? "Could not create publisher." }, { status: response.status });
    return NextResponse.json({ created: true, login_name: result.login_name, pin: result.pin }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Roster import failed." }, { status: 400 });
  }
}
