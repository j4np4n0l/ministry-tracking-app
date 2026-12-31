"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";

const MOVING_INTERVAL = 15_000;
const HEARTBEAT_INTERVAL = 60_000;
const MIN_MOVEMENT_METERS = 20;

function distanceMeters(a: GeolocationCoordinates, b: GeolocationCoordinates) {
  const radians = (value: number) => value * Math.PI / 180;
  const lat = radians(b.latitude - a.latitude);
  const lng = radians(b.longitude - a.longitude);
  const h = Math.sin(lat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(lng / 2) ** 2;
  return 6_371_000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

type Sharing = { sharing: boolean; error: string; start: () => void; stop: () => Promise<void> };
const SharingContext = createContext<Sharing | null>(null);

export function LocationSharingProvider({ children }: { children: ReactNode }) {
  const client = useMemo(() => createClient(), []);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const session = useRef<string | null>(null);
  const watch = useRef<number | null>(null);
  const timer = useRef<number | null>(null);
  const pending = useRef<Promise<void>>(Promise.resolve());

  const stop = useCallback(async () => {
    const id = session.current;
    session.current = null;
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    setSharing(false);
    if (id) {
      await pending.current.catch(() => {});
      try { await client.rpc("stop_live_location", { p_session: id }); } catch { /* The server expires inactive locations. */ }
    }
  }, [client]);

  const start = useCallback(() => {
    if (session.current) return;
    if (!navigator.geolocation || !window.crypto?.randomUUID) {
      setError("Location sharing requires GPS and a secure connection.");
      return;
    }
    const id = crypto.randomUUID();
    session.current = id;
    setError("");
    setSharing(true);
    let latest: GeolocationCoordinates | null = null;
    let claimed = false;
    let lastSent: GeolocationCoordinates | null = null;
    let lastSentAt = 0;
    let sending = false;
    const publish = () => {
      const point = latest;
      if (!point || session.current !== id || sending) return;
      const elapsed = Date.now() - lastSentAt;
      if (lastSent && elapsed < HEARTBEAT_INTERVAL &&
        (elapsed < MOVING_INTERVAL || distanceMeters(lastSent, point) < MIN_MOVEMENT_METERS)) return;
      sending = true;
      pending.current = pending.current.then(async () => {
        if (session.current !== id) return;
        const coordinates = {
          p_session: id, p_lat: point.latitude, p_lng: point.longitude,
        };
        let { error: failure } = await client.rpc(claimed ? "share_live_location" : "claim_live_location", coordinates);
        // Older installations can continue sharing once their previous session expires.
        if (!claimed && failure?.code === "PGRST202") {
          ({ error: failure } = await client.rpc("share_live_location", coordinates));
        }
        if (!failure) {
          claimed = true;
          lastSent = point;
          lastSentAt = Date.now();
        }
        if (failure && session.current === id) {
          setError(failure.message.includes("another tab") ? failure.message : "Could not share your location.");
          void stop();
        }
      }).catch(() => {
        if (session.current === id) {
          setError("Could not share your location.");
          void stop();
        }
      }).finally(() => { sending = false; });
    };
    watch.current = navigator.geolocation.watchPosition(({ coords }) => {
      const first = !latest;
      latest = coords;
      if (first) publish();
    }, (failure) => {
      if (session.current !== id) return;
      setError(failure.code === 1 ? "Allow location access in your browser to share." : "Could not get your location.");
      if (failure.code === 1) void stop();
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    // Check movement locally; only qualifying changes or heartbeats reach Supabase.
    timer.current = window.setInterval(publish, 5000);
  }, [client, stop]);

  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === "hidden") void stop(); };
    const onPageHide = () => { void stop(); };
    const { data: { subscription } } = client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") window.setTimeout(() => { void stop(); }, 0);
    });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      void stop();
    };
  }, [client, stop]);

  return <SharingContext.Provider value={{ sharing, error, start, stop }}>
    {children}
    {sharing && <div role="status" className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-full border border-emerald-500/40 bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-emerald-400" />Sharing location
      <button type="button" onClick={() => void stop()} className="font-semibold underline">Stop</button>
    </div>}
  </SharingContext.Provider>;
}

export function useLocationSharing() {
  const context = useContext(SharingContext);
  if (!context) throw new Error("Location sharing provider is missing.");
  return context;
}
