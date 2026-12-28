import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { distanceMetres, normalizeName, type ImportData } from "@/lib/data-migration";

export async function migrationOwner() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const { data } = await client.from("profiles").select("role,is_active").eq("id", user.id).maybeSingle();
  if (data?.role !== "admin" || !data.is_active) return null;
  const { data: owner, error } = await client.rpc("is_installation_owner", { p_user: user.id });
  return !error && owner === true ? { client, userId: user.id } : null;
}
export function migrationService() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Server Supabase credentials are missing.");
  return createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
export async function allRows(client: SupabaseClient, table: string, columns: string) {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from(table).select(columns).order("id").range(offset, offset + 999);
    if (error) throw new Error(`Could not read ${table}: ${error.code}`);
    rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return rows;
}
export async function previewImport(client: SupabaseClient, data: ImportData) {
  const [contacts, profiles] = await Promise.all([
    allRows(client, "contacts", "id,contact_name,latitude,longitude,is_archived"),
    allRows(client, "profiles", "id,full_name,role,is_active"),
  ]);
  const names = new Map<string, { lat: number | null; lng: number | null }[]>();
  const contactIds = new Map<string, string>();
  for (const c of contacts) {
    if (c.is_archived) continue;
    contactIds.set(String(c.id).toLowerCase(), normalizeName(String(c.contact_name ?? "")));
    const key = normalizeName(String(c.contact_name ?? ""));
    const list = names.get(key) ?? [];
    list.push({ lat: c.latitude as number | null, lng: c.longitude as number | null }); names.set(key, list);
  }
  let matches = 0;
  const issues: string[] = [...data.warnings];
  const publisherIssues: string[] = [];
  for (const p of data.people) {
    const key = normalizeName(p.name), candidates = names.get(key) ?? [];
    const existingName = contactIds.get(p.key.toLowerCase());
    if (existingName) {
      if (existingName === key) matches++;
      else issues.push(`Person ID belongs to a different name: ${p.name}.`);
      continue;
    }
    const nearby = candidates.filter((c) => p.lat !== null && p.lng !== null && c.lat !== null && c.lng !== null && distanceMetres(p.lat, p.lng, c.lat, c.lng) <= 20);
    if (nearby.length) { matches++; if (issues.length < 200) issues.push(`Possible duplicate Person: ${p.name} (within 20 m).`); }
    else if (candidates.length && p.lat === null && issues.length < 200) issues.push(`Same name without a pin: ${p.name}.`);
    candidates.push({ lat: p.lat, lng: p.lng }); names.set(key, candidates);
  }
  const roster = new Map<string, number>();
  for (const p of profiles) if (p.is_active && p.role !== "circuit_overseer") {
    const key = normalizeName(String(p.full_name)); roster.set(key, (roster.get(key) ?? 0) + 1);
  }
  const seen = new Set<string>();
  for (const name of data.publishers) {
    const key = normalizeName(name);
    if ((seen.has(key) || (roster.get(key) ?? 0) > 1) && publisherIssues.length < 100) publisherIssues.push(`Duplicate publisher name: ${name}.`);
    else if (roster.has(key) && publisherIssues.length < 100) publisherIssues.push(`Publisher already exists and will be referenced: ${name}.`);
    seen.add(key);
  }
  const references = new Set([...data.publishers, ...data.people.map((p) => p.publisher), ...data.visits.flatMap((v) => [v.publisher, ...v.partners.split(/[;,]/)])].map(normalizeName).filter(Boolean));
  const unresolved = [...references].filter((name) => (roster.get(name) ?? 0) !== 1);
  for (const name of unresolved.slice(0, 100)) publisherIssues.push(`Publisher not uniquely matched: ${name}.`);
  return { people: data.people.length, visits: data.visits.length, imageReferences: data.people.filter((p) => p.image).length,
    duplicatePeople: matches, unresolvedPublishers: unresolved.length, issues: [...data.warnings, ...publisherIssues, ...issues.slice(data.warnings.length)].slice(0,200) };
}
