"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Marker, Popup } from "react-leaflet";
import { createClient } from "@/lib/supabase/client";
import { profileMapIcon } from "./device-location";

export type SharedLocation = {
  user_id: string; full_name: string; photo_path: string | null;
  latitude: number; longitude: number; updated_at: string;
};

export function useSharedLocations() {
  const client = useMemo(() => createClient(), []);
  const [locations, setLocations] = useState<SharedLocation[]>([]);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const lastRefresh = useRef(0);
  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible" || inFlight.current) return;
    inFlight.current = true;
    lastRefresh.current = Date.now();
    try {
      const { data, error: failure } = await client.rpc("list_live_locations");
      if (failure) { setError("Live locations are unavailable. Check the database update."); return; }
      setError("");
      const next = (data ?? []) as SharedLocation[];
      setLocations(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    } catch {
      setError("Live locations are unavailable. Please try again.");
    } finally {
      inFlight.current = false;
    }
  }, [client]);
  useEffect(() => {
    let connected = false;
    let eventTimer: number | undefined;
    const initial = window.setTimeout(() => { void refresh(); }, 0);
    const poll = window.setInterval(() => {
      // Expire stale markers locally even if a delete event was missed.
      setLocations(previous => previous.filter(location => Date.now() - Date.parse(location.updated_at) < 90_000));
      if (Date.now() - lastRefresh.current >= (connected ? 60_000 : 30_000)) void refresh();
    }, 30_000);
    const channel = client.channel("people-live-locations")
      .on("postgres_changes", { event: "*", schema: "public", table: "live_locations" }, () => {
        if (eventTimer !== undefined) window.clearTimeout(eventTimer);
        eventTimer = window.setTimeout(() => { void refresh(); }, 1000);
      })
      .subscribe(status => { connected = status === "SUBSCRIBED"; });
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(poll);
      if (eventTimer !== undefined) window.clearTimeout(eventTimer);
      document.removeEventListener("visibilitychange", onVisible);
      void client.removeChannel(channel);
    };
  }, [client, refresh]);
  return { locations, error };
}

function SharedMarker({ location }: { location: SharedLocation }) {
  const icon = useMemo(() => profileMapIcon({ id: location.user_id, full_name: location.full_name, photo_path: location.photo_path }), [location.user_id, location.full_name, location.photo_path]);
  return <Marker position={[location.latitude, location.longitude]} icon={icon} zIndexOffset={900}>
    <Popup>{location.full_name} · Sharing live location</Popup>
  </Marker>;
}

export function SharedLocationMarkers({ locations, ownId }: { locations: SharedLocation[]; ownId?: string }) {
  return <>{locations.filter((p) => p.user_id !== ownId).map((location) => <SharedMarker key={location.user_id} location={location} />)}</>;
}
