"use client";

import { DeviceLocationLayer, useDeviceLocation } from "@/components/maps/device-location";
import { SharedLocationMarkers, useSharedLocations } from "@/components/maps/live-location-sharing";
import { useLocationSharing } from "@/components/location-sharing-provider";
import Link from "next/link";
import { useEffect, useMemo, useReducer } from "react";
import { CircleMarker, MapContainer, Polygon, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { getFollowUpStatus, followUpColorHex, type FollowUpColor } from "@/lib/follow-up-status";
import { findTerritoryForPoint, getBoundaryPolygons } from "@/lib/territory-geometry";

export type MapPerson = {
  id: string;
  contact_name: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  bible_study: boolean;
  interest_status: string | null;
  created_at: string;
  date_recorded?: string | null;
  last_visited: string | null;
  territory_id: string | null;
};
export type MapTerritory = { id: string; name: string; boundary_geojson: unknown };

function FitPeople({ people, territories, focusPeople }: { people: MapPerson[]; territories: MapTerritory[]; focusPeople: boolean }) {
  const map = useMap();

  useEffect(() => {
    const locations = people.filter(
      (person): person is MapPerson & { latitude: number; longitude: number } =>
        person.latitude !== null && person.longitude !== null
    );
    const boundaryPoints = focusPeople && locations.length ? [] : territories.flatMap((territory) => getBoundaryPolygons(territory.boundary_geojson).flat(2));
    const boundsPoints = [
      ...locations.map((person) => [person.latitude, person.longitude] as [number, number]),
      ...boundaryPoints,
    ];
    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 15);
    } else if (boundsPoints.length > 1) {
      map.fitBounds(boundsPoints, { padding: [32, 32], maxZoom: focusPeople ? 15 : 13 });
    }
  }, [map, people, territories, focusPeople]);

  return null;
}

const legend = [
  ["blue", "Regular, under two months"],
  ["green", "Bible study, under two months"],
  ["yellow", "No visit for two months"],
  ["orange", "No visit for six months"],
  ["red", "No visit for one year"],
  ["gray", "Not Interested"],
] as const;

const CLUSTER_MAX_ZOOM = 13;
const colorTieOrder: FollowUpColor[] = ["red", "orange", "yellow", "green", "blue", "gray"];

function dominantPinColor(people: MapPerson[]): FollowUpColor {
  const counts: Record<FollowUpColor, number> = { blue: 0, green: 0, yellow: 0, orange: 0, red: 0, gray: 0 };
  for (const person of people) counts[getFollowUpStatus(person).color]++;
  return colorTieOrder.reduce((best, color) => counts[color] > counts[best] ? color : best);
}

function PeopleMarkers({ people, territories }: { people: MapPerson[]; territories: MapTerritory[] }) {
  const map = useMapEvents({});
  const [, updateViewport] = useReducer((n: number) => n + 1, 0);
  useMapEvents({ moveend: updateViewport, zoomend: updateViewport });
  const zoom = map.getZoom();
  const bounds = map.getBounds().pad(0.15);
  const groups = new Map<string, MapPerson[]>();
  const coincident = new Map<string, MapPerson[]>();
  for (const person of people) {
    if (person.latitude === null || person.longitude === null || !bounds.contains([person.latitude, person.longitude])) continue;
    const point = map.project([person.latitude, person.longitude], zoom);
    if (zoom > CLUSTER_MAX_ZOOM) {
      const locationKey = `${person.latitude}:${person.longitude}`;
      const sameLocation = coincident.get(locationKey) ?? [];
      sameLocation.push(person);
      coincident.set(locationKey, sameLocation);
    }
    const key = zoom <= CLUSTER_MAX_ZOOM
      ? `${Math.floor(point.x / 48)}:${Math.floor(point.y / 48)}`
      : person.id;
    const group = groups.get(key);
    if (group) group.push(person); else groups.set(key, [person]);
  }
  const territoryById = new Map(territories.map((territory) => [territory.id, territory]));
  return <>{Array.from(groups.entries()).map(([key, group]) => {
    const person = group[0];
    if (group.length > 1) {
      const center: [number, number] = [
        group.reduce((sum, p) => sum + p.latitude!, 0) / group.length,
        group.reduce((sum, p) => sum + p.longitude!, 0) / group.length,
      ];
      return <CircleMarker key={`cluster-${key}`} center={center} radius={Math.min(22, 13 + Math.log2(group.length) * 2)}
        pathOptions={{ color: "white", weight: 2, fillColor: followUpColorHex[dominantPinColor(group)], fillOpacity: 0.95 }}>
        <Tooltip permanent direction="center" className="people-cluster-count">{group.length}</Tooltip>
        <Popup>
          <div className="space-y-2">
            {zoom < 18 && <button type="button" className="font-semibold text-blue-700" onClick={() => map.setView(center, Math.min(18, zoom + 2))}>Zoom In</button>}
            <ul className="max-h-40 space-y-1 overflow-y-auto">{group.map((p) => <li key={p.id}><Link href={`/contacts/${p.id}`} className="text-blue-700 hover:underline">{p.contact_name}</Link></li>)}</ul>
          </div>
        </Popup>
      </CircleMarker>;
    }
    const status = getFollowUpStatus(person);
    const color = followUpColorHex[status.color];
    const linkedTerritory = (person.territory_id ? territoryById.get(person.territory_id) : null)
      ?? findTerritoryForPoint(territories, person.latitude!, person.longitude!);
    const sameLocation = coincident.get(`${person.latitude}:${person.longitude}`);
    let markerCenter: [number, number] = [person.latitude!, person.longitude!];
    if (sameLocation && sameLocation.length > 1) {
      const index = sameLocation.findIndex((p) => p.id === person.id);
      const angle = (index / sameLocation.length) * Math.PI * 2;
      const radius = Math.max(13, sameLocation.length * 4);
      const point = map.project(markerCenter, zoom);
      const position = map.unproject([point.x + Math.cos(angle) * radius, point.y + Math.sin(angle) * radius], zoom);
      markerCenter = [position.lat, position.lng];
    }
    return <CircleMarker key={person.id} center={markerCenter} radius={9}
      pathOptions={{ color: "white", weight: 2, fillColor: color, fillOpacity: 0.95 }}>
      <Popup><div className="min-w-40 space-y-1">
        <Link href={`/contacts/${person.id}`} className="font-semibold text-blue-700 hover:underline">{person.contact_name}</Link>
        {person.city && <p className="text-xs text-slate-500">{person.city}</p>}
        {linkedTerritory && <p className="text-xs text-slate-500">Territory: {linkedTerritory.name}</p>}
        <p className="text-xs font-medium" style={{ color }}>{status.label}</p>
      </div></Popup>
    </CircleMarker>;
  })}</>;
}

export default function PeopleMapInner({ people, territories, focusPeople = false }: { people: MapPerson[]; territories: MapTerritory[]; focusPeople?: boolean }) {
  const device = useDeviceLocation();
  const live = useLocationSharing();
  const shared = useSharedLocations();
  const mappedPeople = useMemo(() => people.filter(
    (person) => person.latitude !== null && person.longitude !== null
  ), [people]);
  const firstBoundaryPoint = territories.flatMap((territory) => getBoundaryPolygons(territory.boundary_geojson).flat(2))[0];
  const center: [number, number] = mappedPeople.length
    ? [mappedPeople[0].latitude!, mappedPeople[0].longitude!]
    : firstBoundaryPoint ?? [12.8797, 121.774];
  const polygons = useMemo(() => territories.flatMap((territory) =>
    getBoundaryPolygons(territory.boundary_geojson).map((polygon, index) => ({ territory, polygon, index }))
  ), [territories]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        {legend.map(([color, label]) => (
          <span key={color} className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: followUpColorHex[color] }} />
            {label}
          </span>
        ))}
        {territories.length > 0 && <span className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300"><span className="h-0.5 w-4 bg-blue-600" />Territory boundary</span>}
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-semibold">Live location sharing</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Share with active users as you navigate the app. Sharing stops when you hide or close it.</p></div>
          <button type="button" onClick={live.sharing ? live.stop : live.start} className={live.sharing ? "rounded-xl border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 dark:border-red-800 dark:text-red-400" : "rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white"}>{live.sharing ? "Stop sharing" : "Share my location"}</button>
        </div>
        <p className="mt-2 text-xs text-slate-500">{live.sharing ? "Location sharing enabled" : "Location is not shared"} · {shared.locations.length} sharing</p>
        {(live.error || shared.error || device.error) && <p role="alert" className="mt-2 text-xs text-red-600">{live.error || shared.error || device.error}</p>}
      </section>
      <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
        <MapContainer center={center} zoom={mappedPeople.length || territories.length ? 13 : 6} preferCanvas scrollWheelZoom style={{ height: 560, width: "100%", background: "#e5e7eb" }}>
          <FitPeople people={mappedPeople} territories={territories} focusPeople={focusPeople} />
          <DeviceLocationLayer device={device} />
          <SharedLocationMarkers locations={shared.locations} ownId={device.profile?.id} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {polygons.map(({ territory, polygon, index }) => (
            <Polygon key={`${territory.id}-${index}`} positions={polygon} pathOptions={{ color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.08, weight: 2 }}>
              <Tooltip sticky>{territory.name}</Tooltip>
            </Polygon>
          ))}
          <PeopleMarkers people={mappedPeople} territories={territories} />
        </MapContainer>
      </div>
      {mappedPeople.length === 0 && territories.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          None of the people in this view have a saved map location yet.
        </p>
      )}
      {mappedPeople.length === 0 && territories.length > 0 && <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">Territory boundaries are shown. People pins appear when their records have a saved map location.</p>}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Showing {mappedPeople.length.toLocaleString()} of {people.length.toLocaleString()} people with saved locations.
      </p>
    </div>
  );
}
