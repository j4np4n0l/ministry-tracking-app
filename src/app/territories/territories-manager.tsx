"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, MapPin, Pencil, Plus, Search, Trash2, Upload, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { findTerritoryForPoint, getBoundaryPolygons } from "@/lib/territory-geometry";
import TerritoryMap, { type TerritoryPersonPin, type TerritoryPoint, type TerritoryPolygon } from "./territory-map";

type TerritoryStatus = "available" | "assigned" | "completed";
type Territory = {
  id: string;
  name: string;
  description: string | null;
  status: TerritoryStatus;
  group_id: string | null;
  city_id: string | null;
  map_url: string | null;
  assigned_publisher_id: string | null;
  boundary_geojson: unknown;
  created_at: string;
  updated_at: string;
};
type Publisher = { id: string; full_name: string };
type Group = { id: string; name: string };
type City = { id: string; name: string };
type Person = {
  id: string;
  contact_name: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  territory_id: string | null;
};
type History = {
  id: string;
  territory_id: string;
  action: string;
  publisher_id: string | null;
  group_id: string | null;
  worked_at: string;
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
};
type FormState = {
  name: string;
  description: string;
  city_id: string;
  status: TerritoryStatus;
  assignee_type: "none" | "group";
  assignee_id: string;
  assigned_date: string;
  completed_date: string;
  points: TerritoryPoint[];
  boundary_geojson: unknown | null;
  imported_territories: ImportedTerritory[];
  map_url: string;
};
type ImportedTerritory = { name: string; description: string | null; boundary_geojson: unknown };
type Props = {
  currentUserId: string;
  currentGroupId: string | null;
  role: string;
  territories: Territory[];
  publishers: Publisher[];
  groups: Group[];
  cities: City[];
  people: Person[];
  history: History[];
  loadError: string | null;
};

const statusClasses: Record<TerritoryStatus, string> = {
  available: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  assigned: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  completed: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950";

function DatePickerInput({ value, onChange, ariaLabel, required = false, max }: { value: string; onChange: (value: string) => void; ariaLabel: string; required?: boolean; max?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="relative">
      <input ref={inputRef} type="date" required={required} value={value} max={max} onChange={(event) => onChange(event.target.value)} className={`${inputClass} pr-10`} aria-label={ariaLabel} />
      <button type="button" onClick={() => { const input = inputRef.current; if (input?.showPicker) input.showPicker(); else input?.focus(); }} aria-label={`Open ${ariaLabel.toLowerCase()} calendar`} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-accent"><CalendarDays size={17} /></button>
    </div>
  );
}

function toBoundaryGeoJson(points: TerritoryPoint[]) {
  if (points.length < 3) return null;
  const ring = points.map(([latitude, longitude]) => [longitude, latitude]);
  ring.push([...ring[0]]);
  return { type: "Polygon", coordinates: [ring] };
}

function createForm(territory?: Territory, history: History[] = []): FormState {
  const assigneeType = territory?.group_id ? "group" : "none";
  const actionDate = (action: string) => history
    .filter((entry) => entry.territory_id === territory?.id && entry.action === action)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.worked_at ?? "";
  return {
    name: territory?.name ?? "",
    description: territory?.description ?? "",
    city_id: territory?.city_id ?? "",
    status: territory?.status ?? "available",
    assignee_type: assigneeType,
    assignee_id: territory?.group_id ?? "",
    assigned_date: territory ? actionDate("assigned") : getLocalDateInput(),
    completed_date: territory ? actionDate("completed") : getLocalDateInput(),
    points: [],
    boundary_geojson: territory?.boundary_geojson ?? null,
    imported_territories: [],
    map_url: territory?.map_url ?? "",
  };
}

function formatDate(value: string) {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getLocalDateInput() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function TerritoryPreview({ polygons }: { polygons: TerritoryPolygon[] }) {
  const points = polygons.flatMap((polygon) => polygon[0] ?? []);
  if (!points.length) {
    return <div className="flex h-24 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500 dark:bg-slate-800">No boundary drawn</div>;
  }
  const latitudes = points.map(([latitude]) => latitude);
  const longitudes = points.map(([, longitude]) => longitude);
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);
  const minLng = Math.min(...longitudes);
  const maxLng = Math.max(...longitudes);
  const latRange = maxLat - minLat || 1;
  const lngRange = maxLng - minLng || 1;
  const scale = (polygon: TerritoryPoint[]) => polygon.map(([latitude, longitude]) => [
      8 + ((longitude - minLng) / lngRange) * 84,
      8 + ((maxLat - latitude) / latRange) * 44,
    ]);
  return (
    <div className="h-24 overflow-hidden rounded-xl bg-blue-50 dark:bg-blue-950/40">
      <svg viewBox="0 0 100 60" className="h-full w-full" aria-label="Territory boundary preview">
        {polygons.map((polygon, index) => {
          const scaled = scale(polygon[0] ?? []);
          return <polygon key={index} points={scaled.map(([x, y]) => `${x},${y}`).join(" ")} fill="#3b82f633" stroke="#2563eb" strokeWidth="1" />;
        })}
      </svg>
    </div>
  );
}

function decodeKmlFromKmz(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  const minOffset = Math.max(0, buffer.byteLength - 65557);
  let eocd = -1;
  for (let offset = buffer.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("This KMZ file does not contain a valid ZIP directory.");

  const fileCount = view.getUint16(eocd + 10, true);
  let directoryOffset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  let selected: { method: number; compressedSize: number; localOffset: number } | null = null;
  for (let index = 0; index < fileCount; index += 1) {
    if (view.getUint32(directoryOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(directoryOffset + 10, true);
    const compressedSize = view.getUint32(directoryOffset + 20, true);
    const nameLength = view.getUint16(directoryOffset + 28, true);
    const extraLength = view.getUint16(directoryOffset + 30, true);
    const commentLength = view.getUint16(directoryOffset + 32, true);
    const localOffset = view.getUint32(directoryOffset + 42, true);
    const nameStart = directoryOffset + 46;
    const name = decoder.decode(new Uint8Array(buffer, nameStart, nameLength));
    if (/\.kml$/i.test(name) && (!selected || /(^|\/)doc\.kml$/i.test(name))) {
      selected = { method, compressedSize, localOffset };
      if (/(^|\/)doc\.kml$/i.test(name)) break;
    }
    directoryOffset = nameStart + nameLength + extraLength + commentLength;
  }
  if (!selected) throw new Error("No KML document was found inside this KMZ file.");

  const localNameLength = view.getUint16(selected.localOffset + 26, true);
  const localExtraLength = view.getUint16(selected.localOffset + 28, true);
  const dataStart = selected.localOffset + 30 + localNameLength + localExtraLength;
  const compressed = new Uint8Array(buffer, dataStart, selected.compressedSize);
  if (selected.method === 0) return Promise.resolve(decoder.decode(compressed));
  if (selected.method !== 8) throw new Error("This KMZ uses an unsupported compression method. Save it again as a standard KMZ.");
  if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot open compressed KMZ files. Extract doc.kml and import that file instead.");
  try {
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat));
    return new Response(stream).text();
  } catch {
    throw new Error("This browser could not decompress the KMZ file. Extract doc.kml and import that file instead.");
  }
}

function parseKmlTerritories(kmlText: string): ImportedTerritory[] {
  const xml = new DOMParser().parseFromString(kmlText, "application/xml");
  if (xml.getElementsByTagName("parsererror").length) throw new Error("The KML document could not be read.");
  const placemarks = Array.from(xml.getElementsByTagNameNS("*", "Placemark"));
  const imported = placemarks.flatMap((placemark, index): ImportedTerritory[] => {
    const polygonNodes = Array.from(placemark.getElementsByTagNameNS("*", "Polygon"));
    const polygons = polygonNodes.flatMap((polygon): number[][][][] => {
      const containers = [
        ...Array.from(polygon.getElementsByTagNameNS("*", "outerBoundaryIs")),
        ...Array.from(polygon.getElementsByTagNameNS("*", "innerBoundaryIs")),
      ];
      const ringNodes = containers.flatMap((container) => Array.from(container.getElementsByTagNameNS("*", "coordinates")));
      const coordinateNodes = ringNodes.length ? ringNodes : Array.from(polygon.getElementsByTagNameNS("*", "coordinates"));
      const rings = coordinateNodes.flatMap((coordinateNode): number[][][] => {
        const coordinates = (coordinateNode.textContent ?? "").trim().split(/\s+/).flatMap((tuple): number[][] => {
          const [longitude, latitude] = tuple.split(",").map(Number);
          return Number.isFinite(longitude) && Number.isFinite(latitude) && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90
            ? [[longitude, latitude]]
            : [];
        });
        if (coordinates.length < 3) return [];
        const first = coordinates[0];
        const last = coordinates[coordinates.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) coordinates.push([...first]);
        return [coordinates];
      });
      return rings.length ? [rings] : [];
    });
    if (!polygons.length) return [];
    const nameNode = Array.from(placemark.children).find((child) => child.localName === "name");
    const descriptionNode = Array.from(placemark.children).find((child) => child.localName === "description");
    const name = nameNode?.textContent?.trim() || `Territory ${String(index + 1).padStart(2, "0")}`;
    const boundary_geojson = polygons.length === 1
      ? { type: "Polygon", coordinates: polygons[0] }
      : { type: "MultiPolygon", coordinates: polygons };
    return [{ name, description: descriptionNode?.textContent?.trim() || null, boundary_geojson }];
  });
  if (!imported.length) throw new Error("No named polygon territories were found in this KML file.");
  return imported;
}

export default function TerritoriesManager({ currentUserId, currentGroupId, role, territories: initialTerritories, publishers, groups, cities, people: initialPeople, history: initialHistory, loadError }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const canManage = role === "admin";
  const isServant = role === "ministerial_servant";
  const isOverseer = role === "circuit_overseer";
  const [actionBusy, setActionBusy] = useState(false);
  const [completeTarget, setCompleteTarget] = useState<Territory | null>(null);
  const [completionDate, setCompletionDate] = useState(getLocalDateInput());
  async function territoryAction(name: "request_my_territory" | "complete_my_territory", territory: Territory) {
    setActionBusy(true); setError(""); setNotice("");
    const args = name === "request_my_territory" ? { p_territory: territory.id } : { p_territory: territory.id, p_date: completionDate };
    const { error: actionError } = await supabase.rpc(name, args);
    setActionBusy(false);
    if (actionError) { setError(actionError.message); return; }
    if (name === "complete_my_territory") {
      setTerritories((items) => items.map((t) => t.id === territory.id ? { ...t, status: "completed" } : t));
      setHistory((items) => [{ id: crypto.randomUUID(), territory_id: territory.id, action: "completed", publisher_id: null, group_id: currentGroupId, worked_at: completionDate, notes: null, recorded_by: currentUserId, created_at: new Date().toISOString() }, ...items]);
      setCompleteTarget(null);
      invalidatePeopleCache();
      setNotice("Territory marked completed.");
    } else setNotice("Assignment requested. An elder can review it in Settings.");
  }
  const [territories, setTerritories] = useState(initialTerritories);
  const [people, setPeople] = useState(initialPeople);
  const [history, setHistory] = useState(initialHistory);
  const [selectedId, setSelectedId] = useState(initialTerritories[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState(currentGroupId ?? "all");
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() => createForm());
  const [saving, setSaving] = useState(false);
  const [importingMap, setImportingMap] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [workDate, setWorkDate] = useState(getLocalDateInput);
  const [workNotes, setWorkNotes] = useState("");
  const [loggingWork, setLoggingWork] = useState(false);
  const [workTarget, setWorkTarget] = useState<Territory | null>(null);
  const detailRef = useRef<HTMLElement>(null);
  const directoryRef = useRef<HTMLElement>(null);
  const mapFileRef = useRef<HTMLInputElement>(null);

  const publisherName = useMemo(() => new Map(publishers.map((publisher) => [publisher.id, publisher.full_name])), [publishers]);
  const groupName = useMemo(() => new Map(groups.map((group) => [group.id, group.name])), [groups]);
  const cityName = useMemo(() => new Map(cities.map((city) => [city.id, city.name])), [cities]);
  const groupTerritories = useMemo(() => currentGroupId ? territories.filter((territory) => territory.group_id === currentGroupId && territory.status === "assigned") : [], [territories, currentGroupId]);
  const filteredTerritories = useMemo(() => {
    const query = search.trim().toLowerCase();
    return territories.filter((territory) => {
      const assignee = territory.assigned_publisher_id
        ? publisherName.get(territory.assigned_publisher_id) ?? ""
        : territory.group_id ? groupName.get(territory.group_id) ?? "" : "";
      return (!query || `${territory.name} ${territory.description ?? ""} ${cityName.get(territory.city_id ?? "") ?? ""} ${assignee}`.toLowerCase().includes(query))
        && (statusFilter === "all" || territory.status === statusFilter)
        && (cityFilter === "all" || territory.city_id === cityFilter)
        && (assigneeFilter === "all" || territory.group_id === assigneeFilter);
    }).sort((a, b) => Number(b.status === "assigned") - Number(a.status === "assigned"));
  }, [territories, search, statusFilter, cityFilter, assigneeFilter, publisherName, groupName, cityName]);
  const selected = filteredTerritories.find((territory) => territory.id === selectedId) ?? filteredTerritories[0] ?? null;
  const selectedPeople = people.flatMap((person) => {
    if (person.territory_id === selected?.id) return [{ ...person, linked_by_boundary: false }];
    if (person.territory_id || person.latitude === null || person.longitude === null) return [];
    const matchedTerritory = findTerritoryForPoint(territories, person.latitude, person.longitude);
    return matchedTerritory?.id === selected?.id ? [{ ...person, linked_by_boundary: true }] : [];
  });
  const mapPeople: TerritoryPersonPin[] = selectedPeople.flatMap((person) =>
    person.latitude !== null && person.longitude !== null
      ? [{ id: person.id, name: person.contact_name, latitude: person.latitude, longitude: person.longitude }]
      : []
  );
  const statusCounts = {
    available: territories.filter((item) => item.status === "available").length,
    assigned: territories.filter((item) => item.status === "assigned").length,
    completed: territories.filter((item) => item.status === "completed").length,
  };
  const selectedHistory = history.filter((entry) => entry.territory_id === selected?.id);
  const assignedDateByTerritory = new Map<string, { date: string; createdAt: string }>();
  const completedDateByTerritory = new Map<string, { date: string; createdAt: string }>();
  for (const entry of history) {
    if (entry.action === "assigned") {
      const previous = assignedDateByTerritory.get(entry.territory_id);
      if (!previous || entry.created_at > previous.createdAt) {
        assignedDateByTerritory.set(entry.territory_id, { date: entry.worked_at, createdAt: entry.created_at });
      }
    } else if (entry.action === "completed") {
      const previous = completedDateByTerritory.get(entry.territory_id);
      if (!previous || entry.created_at > previous.createdAt) {
        completedDateByTerritory.set(entry.territory_id, { date: entry.worked_at, createdAt: entry.created_at });
      }
    }
  }

  function openCreate() {
    setEditingId(null);
    setForm(createForm());
    setError("");
    setShowEditor(true);
  }

  function openEdit(territory: Territory) {
    setEditingId(territory.id);
    setForm(createForm(territory, history));
    setError("");
    setShowEditor(true);
  }

  function updateForm<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function importMapFile(file: File) {
    setImportingMap(true);
    setError("");
    try {
      const extension = file.name.toLowerCase().split(".").pop();
      const kmlText = extension === "kmz"
        ? await decodeKmlFromKmz(await file.arrayBuffer())
        : extension === "kml" ? await file.text() : null;
      if (!kmlText) throw new Error("Choose a KML or KMZ file.");
      const imported = parseKmlTerritories(kmlText);
      if (editingId && imported.length > 1) {
        throw new Error(`This file has ${imported.length} named territories. Close this editor and use Add territory to import them as separate records.`);
      }
      setForm((current) => editingId
        ? {
            ...current,
            points: [],
            imported_territories: [],
            name: current.name || imported[0].name,
            description: imported[0].description ?? current.description,
            boundary_geojson: imported[0].boundary_geojson,
          }
        : {
            ...current,
            name: imported[0].name,
            points: [],
            boundary_geojson: null,
            imported_territories: imported,
          }
      );
      setNotice(editingId
        ? "Territory boundary imported. Save changes to keep it."
        : `${imported.length} named territory${imported.length === 1 ? "" : "ies"} ready to import. Names will be preserved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to import this map.");
    } finally {
      setImportingMap(false);
      if (mapFileRef.current) mapFileRef.current.value = "";
    }
  }

  async function insertHistory(territoryId: string, action: string, publisherId: string | null, groupId: string | null, notes: string | null, workedAt = new Date().toISOString().slice(0, 10)) {
    const { data, error: historyError } = await supabase
      .from("territory_history")
      .insert({ territory_id: territoryId, action, publisher_id: publisherId, group_id: groupId, notes, worked_at: workedAt, recorded_by: currentUserId })
      .select("id, territory_id, action, publisher_id, group_id, worked_at, notes, recorded_by, created_at")
      .single();
    if (!historyError && data) setHistory((current) => [data, ...current]);
    return historyError;
  }

  async function saveTerritory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const name = form.name.trim();
    if (!name && form.imported_territories.length === 0) {
      setError("Enter a territory name.");
      setSaving(false);
      return;
    }
    if (form.status === "assigned" && (form.assignee_type !== "group" || !form.assignee_id)) {
      setError("Choose a group for an assigned territory.");
      setSaving(false);
      return;
    }
    if (form.status === "assigned" && !form.assigned_date) {
      setError("Choose the date this territory was assigned.");
      setSaving(false);
      return;
    }
    if (form.status === "completed" && !form.completed_date) {
      setError("Choose the date this territory was completed.");
      setSaving(false);
      return;
    }
    const groupId = form.assignee_type === "group" && form.status !== "available" ? form.assignee_id : null;
    const status: TerritoryStatus = form.status === "assigned" && !groupId ? "available" : form.status;
    const values = {
      name,
      description: form.description.trim() || null,
      city_id: form.city_id || null,
      status,
      group_id: status === "available" ? null : groupId,
      assigned_publisher_id: null,
      boundary_geojson: form.boundary_geojson ?? toBoundaryGeoJson(form.points),
      map_url: form.map_url.trim() || null,
    };

    if (!editingId && form.imported_territories.length > 0) {
      const existingNames = new Set(territories.map((territory) => territory.name.trim().toLocaleLowerCase()));
      const importedNames = form.imported_territories.map((item) => item.name.trim());
      const duplicateNames = importedNames.filter((itemName) => existingNames.has(itemName.toLocaleLowerCase()));
      if (duplicateNames.length) {
        setError(`These territory names already exist: ${Array.from(new Set(duplicateNames)).slice(0, 5).join(", ")}${duplicateNames.length > 5 ? ", ..." : ""}. Rename or remove existing records before importing.`);
        setSaving(false);
        return;
      }
      const importedRows = form.imported_territories.map((item) => ({
        ...values,
        name: item.name.trim(),
        description: item.description ?? values.description,
        boundary_geojson: item.boundary_geojson,
      }));
      const { data, error: importError } = await supabase
        .from("territories")
        .insert(importedRows)
        .select("id, name, description, status, group_id, city_id, map_url, assigned_publisher_id, boundary_geojson, created_at, updated_at");
      if (importError || !data) {
        setError(importError?.message ?? "Unable to import these territories.");
        setSaving(false);
        return;
      }
      const importedTerritories = data as Territory[];
      invalidatePeopleCache();
      setTerritories((current) => [...current, ...importedTerritories].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedId(importedTerritories[0]?.id ?? "");
      if (status !== "available") {
        const action = status === "completed" ? "completed" : "assigned";
        const entries = importedTerritories.map((territory) => ({
          territory_id: territory.id,
          action,
          publisher_id: territory.assigned_publisher_id,
          group_id: territory.group_id,
          worked_at: status === "completed" ? form.completed_date : form.assigned_date,
          notes: "Territory created from a KML/KMZ import.",
          recorded_by: currentUserId,
        }));
        const { data: historyRows, error: historyError } = await supabase.from("territory_history").insert(entries).select("id, territory_id, action, publisher_id, group_id, worked_at, notes, recorded_by, created_at");
        if (historyError) setNotice(`${importedTerritories.length} territories imported, but assignment history could not be recorded: ${historyError.message}`);
        else {
          setHistory((current) => [...(historyRows as History[] ?? []), ...current]);
          setNotice(`${importedTerritories.length} named territories imported.`);
        }
      } else {
        setNotice(`${importedTerritories.length} named territories imported.`);
      }
      setShowEditor(false);
      setSaving(false);
      return;
    }

    const previous = territories.find((territory) => territory.id === editingId);
    let savedTerritory: Territory | null = null;
    if (editingId) {
      const { data, error: updateError } = await supabase.from("territories").update(values).eq("id", editingId).select("id, name, description, status, group_id, city_id, map_url, assigned_publisher_id, boundary_geojson, created_at, updated_at").single();
      if (updateError) {
        setError(updateError.message);
        setSaving(false);
        return;
      }
      savedTerritory = data as Territory;
      invalidatePeopleCache();
      setTerritories((current) => current.map((territory) => territory.id === editingId ? savedTerritory! : territory));
    } else {
      const { data, error: insertError } = await supabase.from("territories").insert(values).select("id, name, description, status, group_id, city_id, map_url, assigned_publisher_id, boundary_geojson, created_at, updated_at").single();
      if (insertError) {
        setError(insertError.message);
        setSaving(false);
        return;
      }
      savedTerritory = data as Territory;
      invalidatePeopleCache();
      setTerritories((current) => [...current, savedTerritory!].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedId(savedTerritory.id);
    }

    const assignmentChanged = !previous || previous.group_id !== savedTerritory.group_id || previous.assigned_publisher_id !== savedTerritory.assigned_publisher_id;
    const statusChanged = !previous || previous.status !== savedTerritory.status;
    const latestActionDate = (action: string) => history
      .filter((entry) => entry.territory_id === savedTerritory.id && entry.action === action)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.worked_at ?? "";
    const assignedDateChanged = savedTerritory.status === "assigned" && latestActionDate("assigned") !== form.assigned_date;
    const completedDateChanged = savedTerritory.status === "completed" && latestActionDate("completed") !== form.completed_date;
    if (assignmentChanged || statusChanged || assignedDateChanged || completedDateChanged) {
      const action = savedTerritory.status === "completed" ? "completed" : savedTerritory.status === "available" ? "made_available" : "assigned";
      const actionDate = action === "assigned" ? form.assigned_date : action === "completed" ? form.completed_date : undefined;
      const historyError = await insertHistory(savedTerritory.id, action, savedTerritory.assigned_publisher_id, savedTerritory.group_id, "Territory assignment or status updated.", actionDate);
      if (historyError) setNotice(`Territory saved, but its history entry could not be recorded: ${historyError.message}`);
    }
    setShowEditor(false);
    setSaving(false);
  }

  async function logWork(event: React.FormEvent<HTMLFormElement>, territory: Territory | null) {
    event.preventDefault();
    if (!territory) return;
    setLoggingWork(true);
    setError("");
    const historyError = await insertHistory(territory.id, "worked", currentUserId, territory.group_id, workNotes.trim() || null, workDate);
    if (historyError) setError(historyError.message);
    else {
      setWorkNotes("");
      invalidatePeopleCache();
      setNotice(`Work logged for ${territory.name}.`);
      setWorkTarget(null);
    }
    setLoggingWork(false);
  }

  async function unlinkPerson(personId: string) {
    if (!selected) return;
    setError("");
    const { error: updateError } = await supabase.from("contacts").update({ territory_id: null }).eq("id", personId);
    if (updateError) setError(updateError.message);
    else { invalidatePeopleCache(); setPeople((current) => current.map((person) => person.id === personId ? { ...person, territory_id: null } : person)); }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Territories</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Manage group assignments, boundaries, and field-work history.</p>
        </div>
        {canManage && <div className="flex flex-wrap gap-2"><Link href="/groups" className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold dark:border-slate-700"><Users size={17} /> Manage groups</Link><button type="button" onClick={openCreate} className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"><Plus size={17} /> Add territory</button></div>}
      </header>

      {loadError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">Some territory information could not be loaded: {loadError}. Apply the territory management migration, then refresh.</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">{notice}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <div className="flex items-center gap-2"><Users size={19} className="text-accent" /><h3 className="text-lg font-semibold">My group’s assigned territories</h3></div>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{currentGroupId ? `Assigned to ${groupName.get(currentGroupId) ?? "your group"}` : "Your account has no group assigned."}</p>
        {groupTerritories.length ? <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {groupTerritories.map((territory) => <article key={territory.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <div className="flex items-start justify-between gap-2">
              <button type="button" className="text-left font-semibold hover:text-accent hover:underline" onClick={() => {
                setSearch(""); setStatusFilter("all"); setCityFilter("all"); setAssigneeFilter("all"); setSelectedId(territory.id);
                requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
              }}>{territory.name}</button>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${statusClasses[territory.status]}`}>{territory.status}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">{cityName.get(territory.city_id ?? "") ?? "No city assigned"}</p>
            {!isOverseer && <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => { setError(""); setNotice(""); setWorkDate(getLocalDateInput()); setWorkNotes(""); setWorkTarget(territory); }}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white hover:opacity-90"><Check size={16} /> Log work</button>
            {isServant && <button type="button" onClick={() => { setCompletionDate(getLocalDateInput()); setCompleteTarget(territory); }} className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">Complete</button>}
            </div>}
          </article>)}
        </div> : <p className="mt-3 text-sm text-slate-500">{currentGroupId ? "No active assigned territories for your group yet." : "Assigned territories will appear here when you join a group."}</p>}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.5fr)]">
        <section ref={directoryRef} className="scroll-mt-24 space-y-3">
          <h3 className="text-lg font-semibold">Territory directory</h3>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-3">
            <label className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search territories" className={`${inputClass} pl-9`} />
            </label>
            <select value={cityFilter} onChange={(event) => setCityFilter(event.target.value)} aria-label="Filter by city" className={inputClass}>
              <option value="all">All cities</option>
              {cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
            </select>
            <select value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)} aria-label="Filter by assigned group" className={inputClass}>
              <option value="all">All groups</option>
              {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            {filteredTerritories.map((territory) => {
              const polygons = getBoundaryPolygons(territory.boundary_geojson);
              const assignedTo = territory.assigned_publisher_id
                ? publisherName.get(territory.assigned_publisher_id)
                : territory.group_id ? groupName.get(territory.group_id) : null;
              return (
                <button type="button" key={territory.id} onClick={() => setSelectedId(territory.id)} className={`grid w-full gap-3 rounded-2xl border p-3 text-left transition-colors sm:grid-cols-[112px_minmax(0,1fr)] ${selected?.id === territory.id ? "border-accent bg-accent-soft/50" : "border-slate-200 bg-white hover:border-accent/50 dark:border-slate-800 dark:bg-slate-900"}`}>
                  <TerritoryPreview polygons={polygons} />
                  <span className="min-w-0">
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{territory.name}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${statusClasses[territory.status]}`}>{territory.status}</span>
                    </span>
                    <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{cityName.get(territory.city_id ?? "") ?? "No city"}{assignedTo ? ` · ${assignedTo}` : " · Unassigned"}</span>
                    {(territory.status === "assigned" || territory.status === "completed") && assignedDateByTerritory.has(territory.id) && <span className="mt-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Assigned {formatDate(assignedDateByTerritory.get(territory.id)!.date)}</span>}
                    {territory.status === "completed" && completedDateByTerritory.has(territory.id) && <span className="mt-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Completed {formatDate(completedDateByTerritory.get(territory.id)!.date)}</span>}
                    <span className="mt-2 line-clamp-2 block text-xs text-slate-500 dark:text-slate-400">{territory.description || "No description"}</span>
                  </span>
                </button>
              );
            })}
            {filteredTerritories.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">No territories match these filters.</div>}
          </div>
        </section>

        {selected ? (
          <section ref={detailRef} className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-bold">{selected.name}</h3>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusClasses[selected.status]}`}>{selected.status}</span>
                </div>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{cityName.get(selected.city_id ?? "") ?? "No city assigned"}</p>
                {selected.description && <p className="mt-3 max-w-2xl text-sm text-slate-600 dark:text-slate-300">{selected.description}</p>}
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Assigned to: {selected.assigned_publisher_id ? publisherName.get(selected.assigned_publisher_id) : selected.group_id ? groupName.get(selected.group_id) : "No one"}</p>
              </div>
              {isServant && selected.status === "available" && currentGroupId && <button type="button" disabled={actionBusy} onClick={() => void territoryAction("request_my_territory", selected)} className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Request for my group</button>}
              {canManage && <button type="button" onClick={() => openEdit(selected)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><Pencil size={15} /> Edit territory</button>}
            </div>

            <TerritoryMap points={[]} polygons={getBoundaryPolygons(selected.boundary_geojson)} people={mapPeople} height={380} />
            {selected.map_url && <a href={selected.map_url} target="_blank" rel="noreferrer" className="inline-flex text-sm font-medium text-accent hover:underline">Open saved map link</a>}

            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <div className="mb-3 flex items-center gap-2"><Users size={17} className="text-accent" /><h4 className="font-semibold">People in this territory ({selectedPeople.length})</h4></div>
              {selectedPeople.length ? <ul className="mb-3 divide-y divide-slate-100 dark:divide-slate-800">
                {selectedPeople.map((person) => <li key={person.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0"><Link href={`/contacts/${person.id}`} className="font-medium hover:text-accent">{person.contact_name}</Link>{person.city && <span className="ml-2 text-xs text-slate-500">{person.city}</span>}{person.linked_by_boundary && <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">Inside boundary</span>}</span>{!isOverseer && !isServant && !person.linked_by_boundary && <button type="button" onClick={() => void unlinkPerson(person.id)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Remove ${person.contact_name} from territory`}><Trash2 size={15} /></button>}</li>)}
              </ul> : <p className="mb-3 text-sm text-slate-500">No People are linked yet. People with pins inside this boundary appear automatically.</p>}
            </section>

            {!isOverseer && (!isServant || (selected.group_id === currentGroupId && selected.status === "assigned")) && <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h4 className="font-semibold">Record territory work</h4>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Adds the logged-in publisher and date to territory history.</p>
              <form onSubmit={(event) => void logWork(event, selected)} className="mt-3 grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)_auto]">
                <DatePickerInput value={workDate} onChange={setWorkDate} max={getLocalDateInput()} required ariaLabel="Date territory was worked" />
                <input value={workNotes} onChange={(event) => setWorkNotes(event.target.value)} placeholder="Notes (optional)" className={inputClass} />
                <button type="submit" disabled={loggingWork} className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Check size={16} /> {loggingWork ? "Saving..." : "Log work"}</button>
              </form>
            </section>}

            <section>
              <h4 className="mb-2 flex items-center gap-2 font-semibold"><CalendarDays size={17} className="text-accent" /> Territory history</h4>
              {selectedHistory.length ? <ol className="space-y-2">
                {selectedHistory.map((entry) => {
                  const who = entry.publisher_id ? publisherName.get(entry.publisher_id) : entry.group_id ? groupName.get(entry.group_id) : null;
                  const actionLabel: Record<string, string> = { assigned: "Assigned", worked: "Worked", completed: "Completed", made_available: "Made available" };
                  return <li key={entry.id} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/70"><div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{actionLabel[entry.action] ?? entry.action}{who ? ` · ${who}` : entry.action === "worked" ? " · Publisher unavailable" : ""}</span><time className="text-xs text-slate-500">{formatDate(entry.worked_at)}</time></div>{entry.notes && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{entry.notes}</p>}</li>;
                })}
              </ol> : <p className="text-sm text-slate-500">No history recorded yet.</p>}
            </section>
          </section>
        ) : <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700"><MapPin className="mx-auto text-slate-400" /><p className="mt-3 font-medium">No territory selected</p><p className="mt-1 text-sm text-slate-500">Choose a territory from the list or add one.</p></div>}
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {(["available", "assigned", "completed"] as TerritoryStatus[]).map((status) => (
          <button type="button" key={status} onClick={() => { setStatusFilter((current) => current === status ? "all" : status); directoryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} aria-pressed={statusFilter === status} className={`rounded-xl border p-4 text-left dark:border-slate-800 dark:bg-slate-900 ${statusFilter === status ? "border-accent bg-accent-soft" : "border-slate-200 bg-white"}`}>
            <p className="text-sm capitalize text-slate-500 dark:text-slate-400">{status}</p>
            <p className="mt-1 text-2xl font-semibold">{statusCounts[status]}</p>
          </button>
        ))}
      </section>

      {completeTarget && <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4"><section role="dialog" aria-modal="true" aria-label="Complete territory" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 dark:bg-slate-900"><h3 className="font-semibold">Complete {completeTarget.name}</h3><DatePickerInput value={completionDate} onChange={setCompletionDate} max={getLocalDateInput()} required ariaLabel="Date completed" /><div className="flex justify-end gap-3"><button type="button" onClick={() => setCompleteTarget(null)}>Cancel</button><button type="button" disabled={actionBusy || !completionDate} onClick={() => void territoryAction("complete_my_territory", completeTarget)} className="rounded-lg bg-accent px-3 py-2 text-white disabled:opacity-50">Complete</button></div>{error && <p role="alert" className="text-red-600">{error}</p>}</section></div>}
      {workTarget && <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !loggingWork) setWorkTarget(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="log-work-title" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
          <div><h3 id="log-work-title" className="text-lg font-bold">Log territory work</h3><p className="text-sm text-slate-500">{workTarget.name}</p></div>
          <form onSubmit={(event) => void logWork(event, workTarget)} className="space-y-3">
            <div><label className="mb-1 block text-sm font-medium">Date worked</label><DatePickerInput value={workDate} onChange={setWorkDate} max={getLocalDateInput()} required ariaLabel="Date territory was worked" /></div>
            <label className="block text-sm font-medium">Notes (optional)<textarea rows={3} value={workNotes} onChange={(event) => setWorkNotes(event.target.value)} className={`${inputClass} mt-1`} /></label>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-2"><button type="button" disabled={loggingWork} onClick={() => setWorkTarget(null)} className="rounded-xl border px-4 py-2 dark:border-slate-700">Cancel</button>
              <button type="submit" disabled={loggingWork} className="rounded-xl bg-accent px-4 py-2 font-semibold text-white disabled:opacity-50">{loggingWork ? "Saving…" : "Log work"}</button></div>
          </form>
        </section>
      </div>}

      {showEditor && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setShowEditor(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="territory-editor-title" className="max-h-[94vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:p-6">
            <div><h3 id="territory-editor-title" className="text-xl font-bold">{editingId ? "Edit territory" : "Add territory"}</h3><p className="mt-1 text-sm text-slate-500">Set its boundary, city, status, and assignment.</p></div>
            <form onSubmit={saveTerritory} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium">{form.imported_territories.length ? `Territory names from file (${form.imported_territories.length})` : "Name *"}<input required={!form.imported_territories.length} disabled={form.imported_territories.length > 0} maxLength={160} value={form.imported_territories.length ? `${form.imported_territories.length} named territories ready` : form.name} onChange={(event) => updateForm("name", event.target.value)} className={`${inputClass} mt-1.5 disabled:opacity-70`} />{form.imported_territories.length > 0 && <span className="mt-1 block text-xs text-slate-500">Each polygon will be saved under its KML placemark name.</span>}</label>
                <label className="block text-sm font-medium">City<select value={form.city_id} onChange={(event) => updateForm("city_id", event.target.value)} className={`${inputClass} mt-1.5`}><option value="">No city</option>{cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}</select></label>
              </div>
              <label className="block text-sm font-medium">Description<textarea rows={2} maxLength={1500} value={form.description} onChange={(event) => updateForm("description", event.target.value)} className={`${inputClass} mt-1.5`} /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium">Status<select value={form.status} onChange={(event) => { const status = event.target.value as TerritoryStatus; setForm((current) => ({ ...current, status, assigned_date: status === "assigned" && current.status !== "assigned" ? getLocalDateInput() : current.assigned_date, completed_date: status === "completed" && current.status !== "completed" ? getLocalDateInput() : current.completed_date, ...(status === "available" ? { assignee_type: "none" as const, assignee_id: "" } : {}) })); }} className={`${inputClass} mt-1.5`}><option value="available">Available</option><option value="assigned">Assigned</option><option value="completed">Completed</option></select></label>
                <label className="block text-sm font-medium">Assign to group<select value={form.assignee_id} onChange={(event) => { const groupId = event.target.value; setForm((current) => ({ ...current, assignee_type: groupId ? "group" : "none", assignee_id: groupId, status: groupId && current.status === "available" ? "assigned" : !groupId && current.status === "assigned" ? "available" : current.status, assigned_date: groupId && groupId !== current.assignee_id ? getLocalDateInput() : current.assigned_date })); }} className={`${inputClass} mt-1.5`}><option value="">No group</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select>{groups.length === 0 && <Link href="/groups" className="mt-1 block text-xs text-accent hover:underline">Create a group first</Link>}</label>
              </div>
              {form.status === "assigned" && <label className="block text-sm font-medium">Date assigned *<div className="mt-1.5"><DatePickerInput value={form.assigned_date} onChange={(value) => updateForm("assigned_date", value)} required ariaLabel="Date assigned" /></div></label>}
              {form.status === "completed" && <label className="block text-sm font-medium">Date completed *<div className="mt-1.5"><DatePickerInput value={form.completed_date} onChange={(value) => updateForm("completed_date", value)} required ariaLabel="Date completed" /></div></label>}
              <label className="block text-sm font-medium">Existing map link (optional)<input type="url" value={form.map_url} onChange={(event) => updateForm("map_url", event.target.value)} placeholder="https://..." className={`${inputClass} mt-1.5`} /></label>
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">Territory boundary</p><p className="text-xs text-slate-500">Import a KML/KMZ or click the map to draw at least three points.</p></div><div className="flex flex-wrap gap-2"><input ref={mapFileRef} type="file" accept=".kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importMapFile(file); }} /><button type="button" disabled={importingMap} onClick={() => mapFileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium disabled:opacity-50 dark:border-slate-700"><Upload size={14} /> {importingMap ? "Importing..." : "Import KML / KMZ"}</button><button type="button" onClick={() => setForm((current) => ({ ...current, boundary_geojson: null, points: current.points.slice(0, -1) }))} disabled={!form.points.length} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs disabled:opacity-40 dark:border-slate-700">Undo point</button>{form.imported_territories.length ? <button type="button" onClick={() => setForm((current) => ({ ...current, imported_territories: [], boundary_geojson: null, points: [] }))} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">Clear import</button> : form.boundary_geojson ? <button type="button" onClick={() => setForm((current) => ({ ...current, boundary_geojson: null, points: [] }))} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">Replace boundary</button> : <button type="button" onClick={() => updateForm("points", [])} disabled={!form.points.length} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs disabled:opacity-40 dark:border-slate-700">Clear</button>}</div></div>
                <TerritoryMap points={form.points} polygons={form.imported_territories.length ? form.imported_territories.flatMap((item) => getBoundaryPolygons(item.boundary_geojson)) : getBoundaryPolygons(form.boundary_geojson)} interactive={!form.boundary_geojson && form.imported_territories.length === 0} height={300} onPointsChange={(points) => setForm((current) => ({ ...current, points, boundary_geojson: null, imported_territories: [] }))} />
                <p className="mt-1 text-xs text-slate-500">{form.imported_territories.length ? `${form.imported_territories.length} named territories ready to import` : form.boundary_geojson ? `${getBoundaryPolygons(form.boundary_geojson).length} polygon boundary${getBoundaryPolygons(form.boundary_geojson).length === 1 ? "" : "ies"} loaded` : `${form.points.length} boundary point${form.points.length === 1 ? "" : "s"}`}</p>
              </div>
              {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800"><button type="button" disabled={saving} onClick={() => setShowEditor(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium dark:border-slate-700">Cancel</button><button type="submit" disabled={saving || importingMap} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : form.imported_territories.length ? `Import ${form.imported_territories.length} territories` : editingId ? "Save changes" : "Create territory"}</button></div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
