"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  const refresh = useCallback(async () => {
    const { data, error: failure } = await client.rpc("list_live_locations");
    if (failure) { setError("Live locations are unavailable. Check the database update."); return; }
    setError("");
    setLocations((data ?? []) as SharedLocation[]);
  }, [client]);
  useEffect(() => {
    const initial = window.setTimeout(() => { void refresh(); }, 0);
    const poll = window.setInterval(() => { void refresh(); }, 10000);
    const channel = client.channel("people-live-locations")
      .on("postgres_changes", { event: "*", schema: "public", table: "live_locations" }, () => { void refresh(); })
      .subscribe();
    return () => { window.clearTimeout(initial); window.clearInterval(poll); void client.removeChannel(channel); };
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
