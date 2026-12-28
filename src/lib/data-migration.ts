import { unzipSync, strFromU8 } from "fflate";
import { DOMParser, type Document as XmlDocument, type Element as XmlElement } from "@xmldom/xmldom";
import { importedAgeRange } from "./age-range";

export type ImportSource = "appsheet" | "template";
export type ImportPerson = { key: string; name: string; date: string; city: string; address: string; age: number | null; age_range: string | null; province: string; lat: number | null; lng: number | null; study: boolean; publisher: string; image: string };
export type ImportVisit = { key: string; person: string; date: string; topic: string; bible: string; remarks: string; publisher: string; partners: string };
export type ImportData = { people: ImportPerson[]; visits: ImportVisit[]; publishers: string[]; warnings: string[] };
export const normalizeName = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
export function distanceMetres(a: number, b: number, c: number, d: number) {
  const rad = Math.PI / 180;
  const h = Math.sin((c-a)*rad/2)**2 + Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((d-b)*rad/2)**2;
  return 12710000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function xml(bytes: Uint8Array) {
  const text = strFromU8(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error("Unsupported XML declaration.");
  return new DOMParser().parseFromString(text, "text/xml");
}
function nodes(node: XmlDocument | XmlElement, name: string): XmlElement[] {
  return Array.from(node.getElementsByTagNameNS("*", name));
}
function text(node: XmlElement) { return node.textContent ?? ""; }

export function readWorkbook(bytes: Uint8Array) {
  if (bytes.length > 12 * 1024 * 1024) throw new Error("Workbook exceeds 12 MB.");
  let expanded = 0;
  const files = unzipSync(bytes, { filter: (file) => {
    if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(file.name)) return false;
    expanded += file.originalSize;
    if (expanded > 64 * 1024 * 1024) throw new Error("Workbook expands beyond the supported size.");
    return true;
  } });
  if (!files["xl/workbook.xml"] || !files["xl/_rels/workbook.xml.rels"]) throw new Error("Invalid Excel workbook.");
  const shared = files["xl/sharedStrings.xml"] ? nodes(xml(files["xl/sharedStrings.xml"]), "si").map((n) => nodes(n, "t").map(text).join("")) : [];
  const rels = new Map(nodes(xml(files["xl/_rels/workbook.xml.rels"]), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));
  const result = new Map<string, string[][]>();
  for (const sheet of nodes(xml(files["xl/workbook.xml"]), "sheet")) {
    const target = rels.get(sheet.getAttribute("r:id")) ?? "";
    const path = target.startsWith("/") ? target.slice(1) : "xl/" + target;
    const data = files[path];
    if (!data) continue;
    const rows: string[][] = [];
    for (const row of nodes(xml(data), "row")) {
      if (rows.length >= 25001) throw new Error("A sheet exceeds 25,000 rows.");
      const values: string[] = [];
      for (const cell of nodes(row, "c")) {
        const ref = (cell.getAttribute("r") ?? "").match(/^([A-Z]+)/)?.[1];
        if (!ref) continue;
        let index = 0;
        for (const ch of ref) index = index * 26 + ch.charCodeAt(0) - 64;
        if (index > 100) throw new Error("A sheet exceeds 100 columns.");
        const value = nodes(cell, "v")[0];
        const raw = value ? text(value) : "";
        values[index - 1] = cell.getAttribute("t") === "s" ? shared[Number(raw)] ?? "" : cell.getAttribute("t") === "inlineStr" ? nodes(cell, "t").map(text).join("") : raw;
      }
      if (values.some(Boolean)) rows.push(values);
    }
    result.set(sheet.getAttribute("name") ?? "", rows);
  }
  return result;
}
export function objects(rows: string[][] | undefined) {
  if (!rows?.length) return [];
  const headers = rows[0].map((v) => normalizeName(v ?? ""));
  return rows.slice(1).map((row) => Object.fromEntries(headers.map((h, i) => [h, (row[i] ?? "").trim()])));
}
export function parseWorkbookDate(value: string) {
  if (!value) return "";
  if (/^\d+(\.\d+)?$/.test(value) && Number(value) > 20000 && Number(value) < 90000)
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86400000).toISOString().slice(0, 10);
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso && !Number.isNaN(Date.parse(iso[1]))) return iso[1];
  const us = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (us) return `${us[3]}-${us[1].padStart(2,"0")}-${us[2].padStart(2,"0")}`;
  return "";
}
function coordinate(value: string) {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
export function parseImport(bytes: Uint8Array, source: ImportSource): ImportData {
  if (source !== "template") throw new Error("Legacy imports are disabled. Use the app template.");
  const sheets = readWorkbook(bytes);
  if (!sheets.has("People")) throw new Error("The required People sheet is missing.");
  const warnings: string[] = [];
  const people = objects(sheets.get("People")).map((r) => ({
    key: r["person id"] || "", name: r.name || "",
    date: parseWorkbookDate(r["date recorded"] || r.date || ""), city: r.city || "", address: r.address || "",
    age: r.age && /^\d+$/.test(r.age) && Number(r.age) <= 120 ? Number(r.age) : null,
    age_range: importedAgeRange(r["age range"] || r.age), province: r.province || "",
    lat: coordinate(r.latitude || ""), lng: coordinate(r.longitude || ""),
    study: /^(true|yes|1)$/i.test(r["bible study"] || ""), publisher: r.publisher || "", image: r.image || "",
  }));
  const visits = objects(sheets.get("Visits")).map((r) => ({
    key: r["visit id"] || "", person: r["person id"] || "",
    date: parseWorkbookDate(r["date visited"] || ""), topic: r.topic || "", bible: r["bible text"] || "",
    remarks: r.remarks || "", publisher: r.publisher || "", partners: r.partners || "",
  }));
  const publishers = objects(sheets.get("Publishers")).map((r) => r.publisher || "").filter(Boolean);
  if (!people.length || people.length > 10000 || visits.length > 20000) throw new Error("Import requires People and supports up to 10,000 People and 20,000 Visits.");
  const keys = new Set<string>();
  for (const p of people) {
    if (!p.key || !p.name || keys.has(p.key)) throw new Error("Every Person needs a unique Person ID and a name.");
    keys.add(p.key);
    if ((p.lat === null) !== (p.lng === null) || (p.lat !== null && Math.abs(p.lat) > 90) || (p.lng !== null && Math.abs(p.lng) > 180)) throw new Error("A map pin has invalid coordinates.");
  }
  const visitKeys = new Set<string>();
  for (const v of visits) {
    if (!v.key || visitKeys.has(v.key) || !keys.has(v.person) || !v.date) throw new Error("A Visit has a duplicate ID, missing date, or unknown Person ID.");
    visitKeys.add(v.key);
  }
  return { people, visits, publishers, warnings };
}
