"use client";
import { LocalDeviceLocationLayer } from "@/components/maps/device-location";

import Link from "next/link";
import { useEffect } from "react";
import { CircleMarker, MapContainer, Polygon, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { TerritoryPersonPin, TerritoryPoint, TerritoryPolygon } from "./territory-map";

type Props = {
  points: TerritoryPoint[];
  polygons?: TerritoryPolygon[];
  people?: TerritoryPersonPin[];
  interactive?: boolean;
  height?: number;
  onPointsChange?: (points: TerritoryPoint[]) => void;
};

function MapBounds({ points, polygons, people }: { points: TerritoryPoint[]; polygons: TerritoryPolygon[]; people: TerritoryPersonPin[] }) {
  const map = useMap();

  useEffect(() => {
    const boundaryPoints = [...points, ...polygons.flat(2)];
    if (boundaryPoints.length) {
      map.fitBounds(boundaryPoints, { padding: [24, 24], maxZoom: 16 });
    } else if (people.length) {
      map.fitBounds(people.map((person) => [person.latitude, person.longitude]), { padding: [24, 24], maxZoom: 16 });
    }
  }, [map, points, polygons, people]);

  return null;
}

function AddBoundaryPoint({ enabled, onAdd }: { enabled: boolean; onAdd?: (point: TerritoryPoint) => void }) {
  useMapEvents({
    click(event) {
      if (enabled && onAdd) {
        onAdd([Number(event.latlng.lat.toFixed(6)), Number(event.latlng.lng.toFixed(6))]);
      }
    },
  });
  return null;
}

export default function TerritoryMapInner({ points, polygons = [], people = [], interactive = false, height = 360, onPointsChange }: Props) {
  const center: TerritoryPoint = points[0]
    ?? polygons[0]?.[0]?.[0]
    ?? (people[0] ? [people[0].latitude, people[0].longitude] : [12.8797, 121.774]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
      <MapContainer center={center} zoom={points.length || people.length ? 14 : 6} scrollWheelZoom style={{ height: `${height}px`, width: "100%", background: "#e5e7eb" }}>
        <MapBounds points={points} polygons={polygons} people={people} />
        <LocalDeviceLocationLayer />
        <AddBoundaryPoint enabled={interactive} onAdd={onPointsChange ? (point) => onPointsChange([...points, point]) : undefined} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {polygons.map((polygon, index) => <Polygon key={`polygon-${index}`} positions={polygon} pathOptions={{ color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.2, weight: 2 }} />)}
        {points.length >= 2 && <Polygon positions={points} pathOptions={{ color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.2, weight: 3 }} />}
        {points.map((point, index) => (
          <CircleMarker key={`boundary-${index}`} center={point} radius={5} pathOptions={{ color: "#1d4ed8", fillColor: "white", fillOpacity: 1, weight: 2 }} />
        ))}
        {people.map((person) => (
          <CircleMarker key={person.id} center={[person.latitude, person.longitude]} radius={7} pathOptions={{ color: "white", fillColor: "#ea580c", fillOpacity: 1, weight: 2 }}>
            <Popup>
              <Link href={`/contacts/${person.id}`} className="font-medium text-blue-700 hover:underline">{person.name}</Link>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
