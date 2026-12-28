"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Marker, Popup } from "react-leaflet";
import { createClient } from "@/lib/supabase/client";
import { profileMapIcon, type DeviceLocation } from "./device-location";

export type SharedLocation = {
  user_id: string; full_name: string; photo_path: string | null;
  latitude: number; longitude: number; updated_at: string;
};

export function useLiveLocationSharing(device: DeviceLocation) {
  const client = useMemo(() => createClient(), []);
  const [locations, setLocations] = useState<SharedLocation[]>([]);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const point = useRef(device.point);
  const session = useRef<string | null>(null);
  useEffect(() => { point.current = device.point; }, [device.point]);

  const refresh = useCallback(async () => {
    const { data, error: err } = await client.rpc("list_live_locations");
    if (err) { setError("Live locations are unavailable. Check the database update."); return; }
    setLocations((data ?? []) as SharedLocation[]);
  }, [client]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    const poll = window.setInterval(() => { void refresh(); }, 10000);
    const channel = client.channel("people-live-locations")
      .on("postgres_changes", { event: "*", schema: "public", table: "live_locations" }, () => { void refresh(); })
      .subscribe();
    return () => { window.clearTimeout(timer); window.clearInterval(poll); void client.removeChannel(channel); };
  }, [client, refresh]);

  useEffect(() => {
    if (!sharing || !device.point) return;
    const id = session.current;
    if (!id) return;
    let closed = false;
    let pending: Promise<void> = Promise.resolve();
    const publish = () => {
      pending = pending.then(async () => {
        const p = point.current;
        if (closed || !p) return;
        const { error: err } = await client.rpc("share_live_location", { p_session: id, p_lat: p.latitude, p_lng: p.longitude });
        if (err) { setError(err.message.includes("another tab") ? err.message : "Could not share your location."); setSharing(false); }
      }).catch(() => { setError("Could not share your location."); setSharing(false); });
    };
    publish();
    const timer = window.setInterval(publish, 5000);
    return () => {
      closed = true; window.clearInterval(timer);
      void pending.finally(() => { void client.rpc("stop_live_location", { p_session: id }).then(() => refresh()); });
    };
    // Position updates are read from the ref on each heartbeat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharing, Boolean(device.point), client, refresh]);

  useEffect(() => {
    if (!sharing) return;
    const onVisibility = () => { if (document.visibilityState === "hidden") setSharing(false); };
    const onPageHide = () => setSharing(false);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => { document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener("pagehide", onPageHide); };
  }, [sharing]);
  useEffect(() => {
    if (sharing && device.error) {
      const timer = window.setTimeout(() => setSharing(false), 0);
      return () => window.clearTimeout(timer);
    }
  }, [sharing, device.error]);

  function start() {
    setError(""); session.current = crypto.randomUUID(); device.enable(); setSharing(true);
  }
  function stop() { setSharing(false); }
  return { locations, sharing, error, start, stop };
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
