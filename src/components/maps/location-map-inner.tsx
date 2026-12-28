"use client";
import { LocalDeviceLocationLayer } from "@/components/maps/device-location";

import { useCallback, useEffect, useState } from "react";
import {
  Circle,
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";

type Coordinates = {
  latitude: number;
  longitude: number;
};

const markerIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

function MapEvents({
  onChange,
  interactive,
}: {
  onChange?: (coordinates: Coordinates) => void;
  interactive: boolean;
}) {
  useMapEvents({
    click(event) {
      if (!interactive || !onChange) return;
      onChange({
        latitude: Number(event.latlng.lat.toFixed(7)),
        longitude: Number(event.latlng.lng.toFixed(7)),
      });
    },
  });
  return null;
}

function MapController({
  position,
  hasPosition,
}: {
  position: [number, number];
  hasPosition: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    map.invalidateSize({ pan: false });
    if (hasPosition) {
      map.setView(position, Math.max(map.getZoom(), 16), { animate: false });
    }
  }, [map, position, hasPosition]);

  useEffect(() => {
    const container = map.getContainer();
    let frame = 0;
    const refresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(container);
    refresh();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);

  return null;
}

type Props = {
  latitude: number | null;
  longitude: number | null;
  onChange?: (coordinates: Coordinates) => void;
  interactive?: boolean;
  height?: number;
  autoLocate?: boolean;
  accuracy?: number | null;
  onAccuracyChange?: (accuracy: number | null) => void;
  onLocationError?: (message: string) => void;
};

export default function LocationMapInner({
  latitude,
  longitude,
  onChange,
  interactive = false,
  height = 320,
  autoLocate = false,
  accuracy = null,
  onAccuracyChange,
  onLocationError,
}: Props) {
  const hasPosition = latitude !== null && longitude !== null;
  const [locating, setLocating] = useState(false);
  const [gpsRequested, setGpsRequested] = useState(false);

  const position: [number, number] = hasPosition
    ? [latitude, longitude]
    : [12.8797, 121.774];

  const locateDevice = useCallback(() => {
    if (!navigator.geolocation) {
      onLocationError?.("This browser does not support device location.");
      return;
    }

    setLocating(true);
    onLocationError?.("");

    navigator.geolocation.getCurrentPosition(
      (result) => {
        const coords = {
          latitude: Number(result.coords.latitude.toFixed(7)),
          longitude: Number(result.coords.longitude.toFixed(7)),
        };
        onChange?.(coords);
        onAccuracyChange?.(result.coords.accuracy);
        setLocating(false);
      },
      (error) => {
        const message =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Allow location access in your browser, then try again."
            : error.code === error.POSITION_UNAVAILABLE
              ? "Your device could not determine its location. Check that GPS or location services are enabled."
              : "Getting your location took too long. Try again in an area with a clearer GPS signal.";
        onLocationError?.(message);
        setLocating(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0,
      }
    );
  }, [onChange, onAccuracyChange, onLocationError]);

  useEffect(() => {
    if (autoLocate && interactive && !gpsRequested && !hasPosition) {
      const timer = window.setTimeout(() => { setGpsRequested(true); locateDevice(); }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [autoLocate, interactive, gpsRequested, hasPosition, locateDevice]);

  return (
    <div className="location-map-frame relative isolate overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
      <MapContainer
        center={position}
        zoom={hasPosition ? 17 : 6}
        scrollWheelZoom={interactive}
        dragging={true}
        style={{
          height: `${height}px`,
          width: "100%",
          background: "#e5e7eb",
        }}
      >
        <MapController position={position} hasPosition={hasPosition} />
        <LocalDeviceLocationLayer />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          updateWhenIdle={false}
          keepBuffer={2}
        />
        <MapEvents onChange={onChange} interactive={interactive} />

        {hasPosition && (
          <>
            {accuracy !== null && accuracy > 0 && (
              <Circle
                center={position}
                radius={accuracy}
                pathOptions={{
                  color: "#2563eb",
                  fillColor: "#3b82f6",
                  fillOpacity: 0.13,
                  weight: 2,
                }}
              />
            )}
            <Marker
              position={position}
              icon={markerIcon}
              draggable={interactive}
              eventHandlers={{
                dragend(event) {
                  const point = event.target.getLatLng();
                  onChange?.({
                    latitude: Number(point.lat.toFixed(7)),
                    longitude: Number(point.lng.toFixed(7)),
                  });
                },
              }}
            />
          </>
        )}
      </MapContainer>

      {interactive && (
        <button
          type="button"
          onClick={locateDevice}
          disabled={locating}
          className="absolute right-3 top-3 z-[1000] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-md hover:bg-slate-50 disabled:opacity-60"
        >
          {locating ? "Getting GPS..." : "Use my location"}
        </button>
      )}
    </div>
  );
}
