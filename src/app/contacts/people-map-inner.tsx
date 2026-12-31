"use client";
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircleMarker, MapContainer, Polygon, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { DeviceLocationLayer, useDeviceLocation } from "@/components/maps/device-location";
import { SharedLocationMarkers, useSharedLocations } from "@/components/maps/live-location-sharing";
import { useLocationSharing } from "@/components/location-sharing-provider";
import { getFollowUpStatus, followUpColorHex } from "@/lib/follow-up-status";
import { getBoundaryPolygons } from "@/lib/territory-geometry";
import { loadPeopleMap, type MapBounds, type MapData, type MapFilters } from "./people-map-action";

export type MapPerson = {
  id: string; contact_name: string; city: string | null; latitude: number | null; longitude: number | null;
  bible_study: boolean; interest_status: string | null; created_at: string; date_recorded?: string | null;
  last_visited: string | null; territory_id: string | null;
};
export type MapTerritory = { id: string; name: string; boundary_geojson: unknown };
type Viewport = { zoom: number; bounds: MapBounds };

type DetailEntry = { key: string; bounds: MapBounds; data: MapData; savedAt: number };

function containsBounds(outer: MapBounds, inner: MapBounds) {
  return outer.south <= inner.south && outer.north >= inner.north
    && outer.west <= inner.west && outer.east >= inner.east;
}

function paddedBounds(bounds: MapBounds): MapBounds {
  const lat = (bounds.north - bounds.south) * 0.5;
  const lng = (bounds.east - bounds.west) * 0.5;
  return { south: Math.max(-90, bounds.south-lat), north: Math.min(90, bounds.north+lat),
    west: Math.max(-180, bounds.west-lng), east: Math.min(180, bounds.east+lng) };
}

function MapController({ overview, fitKey, onView, onDefaultZoom }: {
  overview: MapData | null; fitKey: string; onView: (view: Viewport) => void; onDefaultZoom: (zoom: number) => void;
}) {
  const map = useMap();
  const fitted = useRef("");
  const lastView = useRef("");
  const report = useCallback(() => {
    const b = map.getBounds();
    const west = Math.max(-180, b.getWest()), east = Math.min(180, b.getEast());
    if (west > east) return;
    const next = { zoom: map.getZoom(), bounds: { south: Math.max(-90,b.getSouth()), north: Math.min(90,b.getNorth()), west, east } };
    const key = JSON.stringify(next);
    if (lastView.current === key) return;
    lastView.current = key;
    onView(next);
  }, [map, onView]);
  useMapEvents({ moveend: report, zoomend: report });
  useEffect(() => {
    if (!overview || fitted.current === fitKey) return;
    fitted.current = fitKey;
    const bounds = overview.bounds;
    const points: [number, number][] = [];
    if (bounds) points.push([bounds.south, bounds.west], [bounds.north, bounds.east]);
    else for (const t of overview.territories) points.push(...getBoundaryPolygons(t.boundary_geojson).flat(2));
    if (points.length === 2 && points[0][0] === points[1][0] && points[0][1] === points[1][1]) map.setView(points[0], 15);
    else if (points.length > 1) map.fitBounds(points, { padding: [32,32], maxZoom: 13, animate: false });
    onDefaultZoom(map.getZoom());
    report();
  }, [overview, fitKey, map, report, onDefaultZoom]);
  return null;
}

function ClusterMarker({ cluster, name }: { cluster: MapData["clusters"][number]; name?: string }) {
  const map = useMap();
  return <CircleMarker center={[cluster.latitude, cluster.longitude]} radius={Math.min(25, 13 + Math.log2(cluster.count) * 2)}
    pathOptions={{ color: "white", weight: 2, fillColor: followUpColorHex[cluster.color], fillOpacity: 0.95 }}>
    <Tooltip permanent direction="center" className="people-cluster-count">{cluster.count}</Tooltip>
    <Popup><div className="space-y-2"><strong>{name ?? "People in this area"}</strong>
      <p>{cluster.count.toLocaleString()} people</p>
      <button type="button" className="font-semibold text-blue-700" onClick={() => map.setView([cluster.latitude, cluster.longitude], Math.min(18, map.getZoom() + 2))}>Zoom in</button>
    </div></Popup>
  </CircleMarker>;
}

const TerritoryBoundaries = memo(function TerritoryBoundaries({ territories }: { territories: MapTerritory[] }) {
  const polygons = useMemo(() => territories.flatMap(t => getBoundaryPolygons(t.boundary_geojson)
    .map((polygon,index) => ({ t, polygon, index }))), [territories]);
  return <>{polygons.map(({t,polygon,index}) => <Polygon key={`${t.id}-${index}`} positions={polygon}
    pathOptions={{ color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.08, weight: 2 }}>
    <Tooltip sticky>{t.name}</Tooltip></Polygon>)}</>;
});

const legend = [
  ["blue", "Regular, under two months"], ["green", "Bible study, under two months"],
  ["yellow", "No visit for two months"], ["orange", "No visit for six months"],
  ["red", "No visit for one year"], ["gray", "Not Interested"],
] as const;

export default function PeopleMapInner({ userId, filters }: { userId: string; filters: MapFilters }) {
  const filterKey = JSON.stringify(filters);
  const stableFilters = useMemo(() => JSON.parse(filterKey) as MapFilters, [filterKey]);
  const [overview, setOverview] = useState<MapData | null>(null);
  const [detail, setDetail] = useState<DetailEntry | null>(null);
  const detailCache = useRef<DetailEntry[]>([]);
  const [view, setView] = useState<Viewport | null>(null);
  const [defaultZoom, setDefaultZoom] = useState(13);
  const [error, setError] = useState("");
  const [readyKey, setReadyKey] = useState("");
  const [retry, setRetry] = useState(0);
  const device = useDeviceLocation(), live = useLocationSharing(), shared = useSharedLocations();
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void loadPeopleMap(userId, stableFilters).then(data => {
        if (active) { setOverview(data); setReadyKey(filterKey); setError(""); }
      }).catch(() => { if (active) setError("Map could not be loaded. Check the database update or try again."); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [userId, stableFilters, filterKey, retry]);
  useEffect(() => {
    if (!view || view.zoom <= defaultZoom || readyKey !== filterKey) return;
    const cached = detailCache.current.find(entry => entry.key === filterKey
      && Date.now() - entry.savedAt < 120_000 && containsBounds(entry.bounds, view.bounds));
    if (cached) {
      setDetail(cached);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        let bounds = view.zoom >= 14 ? paddedBounds(view.bounds) : view.bounds;
        let data = await loadPeopleMap(userId, stableFilters, bounds);
        // Older database versions can return grouped results for dense areas.
        if (!data.detail && active) {
          bounds = view.bounds;
          data = await loadPeopleMap(userId, stableFilters, bounds);
        }
        if (!active) return;
        const entry = { key: filterKey, bounds, data, savedAt: Date.now() };
        if (data.detail) {
          detailCache.current = [entry, ...detailCache.current.filter(old =>
            old.key === filterKey && Date.now() - old.savedAt < 120_000)].slice(0, 4);
        }
        setDetail(entry);
        setError("");
      })().catch(() => { if (active) setError("Map pins could not be loaded. Try again."); });
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [view, defaultZoom, userId, stableFilters, filterKey, readyKey, retry]);
  const handleView = useCallback((next: Viewport) => { setView(next); }, []);
  const showingDetail = Boolean(view && view.zoom > defaultZoom);
  const matchingDetail = detail && detail.key === filterKey && view
    && containsBounds(detail.bounds, view.bounds) ? detail.data : null;
  // Never show overview clusters while zoomed in.
  const data = showingDetail ? matchingDetail : readyKey === filterKey ? overview : null;
  const territories = useMemo(() => overview?.territories ?? [], [overview]);
  const names = useMemo(() => new Map(territories.map(t => [t.id,t.name])), [territories]);
  const locations = useMemo(() => {
    const groups = new Map<string, MapPerson[]>();
    for (const p of data?.people ?? []) {
      if (p.latitude === null || p.longitude === null) continue;
      if (view && (p.latitude < view.bounds.south || p.latitude > view.bounds.north ||
        p.longitude < view.bounds.west || p.longitude > view.bounds.east)) continue;
      const key = `${p.latitude}:${p.longitude}`;
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    return Array.from(groups.entries());
  }, [data, view]);
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
      {legend.map(([color,label]) => <span key={color} className="inline-flex items-center gap-2 text-xs">
        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: followUpColorHex[color] }} />{label}</span>)}
    </div>
    <section className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-semibold">Live location sharing</h3><p className="mt-1 text-xs text-slate-500">Share with active users as you navigate the app. Sharing stops when you hide or close it.</p></div>
        <button type="button" onClick={live.sharing ? live.stop : live.start} className="rounded-xl border px-3 py-2 text-sm font-semibold">{live.sharing ? "Stop sharing" : "Share my location"}</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{live.sharing ? "Location sharing enabled" : "Location is not shared"} · {shared.locations.length} sharing</p>
      {(live.error || shared.error || device.error) && <p role="alert" className="mt-2 text-xs text-red-600">{live.error || shared.error || device.error}</p>}
    </section>
    {error && <p role="alert">{error} <button className="underline" onClick={() => setRetry(n => n+1)}>Retry</button></p>}
    {!overview && !error && <div role="status" className="h-[560px] rounded-2xl bg-slate-100 p-4 dark:bg-slate-800">Loading map overview…</div>}
    {overview && <div className="overflow-hidden rounded-2xl border dark:border-slate-800">
      <MapContainer center={overview.bounds ? [overview.bounds.south, overview.bounds.west] : [12.8797,121.774]} zoom={overview.bounds && overview.bounds.south === overview.bounds.north && overview.bounds.west === overview.bounds.east ? 15 : 6}
        bounds={overview.bounds && (overview.bounds.south !== overview.bounds.north || overview.bounds.west !== overview.bounds.east)
          ? [[overview.bounds.south, overview.bounds.west], [overview.bounds.north, overview.bounds.east]] : undefined}
        boundsOptions={{ padding: [32,32], maxZoom: 13 }} maxZoom={18} preferCanvas scrollWheelZoom style={{ height: 560, width: "100%", background: "#e5e7eb" }}>
        <MapController overview={readyKey === filterKey ? overview : null} fitKey={filterKey} onView={handleView} onDefaultZoom={setDefaultZoom} />
        <DeviceLocationLayer device={device} />
        <SharedLocationMarkers locations={shared.locations} ownId={device.profile?.id} />
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={18} updateWhenZooming={false} keepBuffer={4} />
        <TerritoryBoundaries territories={territories} />
        {(!showingDetail ? data?.clusters ?? [] : []).map(c => <ClusterMarker key={c.key} cluster={c} name={c.territory_id ? names.get(c.territory_id) : undefined} />)}
        {locations.map(([, people]) => {
          return people.map(person => <CircleMarker key={person.id} center={[person.latitude!,person.longitude!]} radius={9}
            pathOptions={{ color: "white", weight: 2, fillColor: followUpColorHex[getFollowUpStatus(person).color], fillOpacity: 0.95 }}>
            <Popup><div className="max-h-48 space-y-2 overflow-y-auto">{(person === people[people.length - 1] ? people : [person]).map(member => <div key={member.id}>
              <Link href={`/contacts/${member.id}`} className="font-semibold text-blue-700 hover:underline">{member.contact_name}</Link>
              {member.city && <p className="text-xs">{member.city}</p>}
              <p className="text-xs" style={{color: followUpColorHex[getFollowUpStatus(member).color]}}>{getFollowUpStatus(member).label}</p>
            </div>)}</div></Popup>
          </CircleMarker>);
        })}
      </MapContainer>
    </div>}
    <p className="text-xs text-slate-500">{!data ? "Loading map results…" : data.detail
      ? `Showing ${data.people.length.toLocaleString()} people in this map area.`
      : `Showing ${data.clusters.reduce((n,c) => n+c.count,0).toLocaleString()} mapped people in groups. Zoom in for individual pins.`}</p>
  </div>;
}
