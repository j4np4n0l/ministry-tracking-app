"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import { Marker, Popup, useMap } from "react-leaflet";
import { createClient } from "@/lib/supabase/client";

export type DevicePoint = { latitude: number; longitude: number; accuracy: number };
export type MapProfile = { id: string; full_name: string; photo_path: string | null };

export function useDeviceLocation() {
  const client = useMemo(() => createClient(), []);
  const watch = useRef<number | null>(null);
  const [point, setPoint] = useState<DevicePoint | null>(null);
  const [profile, setProfile] = useState<MapProfile | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState("");
  const enable = useCallback(() => {
    if (watch.current !== null) return;
    if (!navigator.geolocation) { setError("Location is unavailable on this device."); return; }
    setError(""); setEnabled(true);
    watch.current = navigator.geolocation.watchPosition(
      ({ coords }) => { setPoint({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }); setError(""); },
      (err) => {
        setError(err.code === 1 ? "Allow location access in your browser to use GPS." : "Could not get your location. Check location services.");
        if (err.code === 1) {
          if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
          watch.current = null; setEnabled(false); setPoint(null);
        }
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
    );
  }, []);
  const disable = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null; setEnabled(false); setPoint(null);
  }, []);
  useEffect(() => {
    let active = true;
    let permission: PermissionStatus | null = null;
    async function init() {
      const { data: { user } } = await client.auth.getUser();
      if (user && active) {
        const { data } = await client.from("profiles").select("id, full_name, photo_path").eq("id", user.id).maybeSingle();
        if (active && data) setProfile(data as MapProfile);
      }
    }
    void init();
    const onPermission = () => { if (!active || !permission) return; if (permission.state === "granted") enable(); else if (permission.state === "denied") disable(); };
    if (navigator.permissions?.query) {
      void navigator.permissions.query({ name: "geolocation" }).then((p) => {
        if (!active) return;
        permission = p; p.addEventListener("change", onPermission); onPermission();
      }).catch(() => {});
    }
    return () => {
      active = false; permission?.removeEventListener("change", onPermission);
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    };
  }, [client, enable, disable]);
  return { point, profile, enabled, error, enable, disable };
}
export type DeviceLocation = ReturnType<typeof useDeviceLocation>;

export function profileMapIcon(profile: MapProfile | null, own = false) {
  const wrapper = document.createElement("div");
  wrapper.style.cssText = `width:42px;height:42px;border-radius:50%;border:3px solid ${own ? "#2563eb" : "#16a34a"};background:white;box-shadow:0 2px 7px #0006;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#1e293b;font:700 18px sans-serif;`;
  if (profile?.photo_path) {
    const img = document.createElement("img");
    img.src = `/api/profile-photo/${profile.id}?v=${encodeURIComponent(profile.photo_path)}`;
    img.alt = ""; img.style.cssText = "width:100%;height:100%;object-fit:cover";
    img.onerror = () => { wrapper.replaceChildren(document.createTextNode(profile.full_name.charAt(0).toUpperCase())); };
    wrapper.appendChild(img);
  } else wrapper.textContent = profile?.full_name.charAt(0).toUpperCase() || "•";
  return L.divIcon({ html: wrapper, className: "", iconSize: [42, 42], iconAnchor: [21, 21] });
}

export function DeviceLocationLayer({ device }: { device: DeviceLocation }) {
  const map = useMap();
  const icon = useMemo(() => profileMapIcon(device.profile, true), [device.profile]);
  const locate = () => {
    if (device.point) map.setView([device.point.latitude, device.point.longitude], Math.max(map.getZoom(), 15));
    else device.enable();
  };
  return <>
    {device.point && <Marker position={[device.point.latitude, device.point.longitude]} icon={icon} zIndexOffset={1000}>
      <Popup>You · {device.profile?.full_name ?? "My location"}</Popup>
    </Marker>}
    {createPortal(<div className="absolute bottom-8 left-3 z-[1000] max-w-64 space-y-1" onClick={(event) => event.stopPropagation()}>
      <button type="button" onClick={locate} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-md">{device.point ? "My location" : "Enable GPS"}</button>
      {device.error && <p role="alert" className="rounded bg-white p-2 text-xs text-red-700 shadow">{device.error}</p>}
    </div>, map.getContainer())}
  </>;
}

export function LocalDeviceLocationLayer() {
  const device = useDeviceLocation();
  return <DeviceLocationLayer device={device} />;
}
