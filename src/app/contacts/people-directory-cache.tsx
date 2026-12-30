"use client";

import { useEffect, useRef, useState } from "react";
import type { PeopleDirectory } from "@/lib/supabase/people-directory";
import { peopleCacheEnabled, readPeopleCache, setPeopleCacheEnabled, syncPeopleDirectory, writePeopleCache, clearPeopleCache } from "@/lib/people-device-cache";
import ContactsList from "./contacts-list";

export default function PeopleDirectoryCache({ userId }: { userId: string }) {
  const [data, setData] = useState<PeopleDirectory | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [persist, setPersist] = useState(true);
  const refresh = useRef<() => void>(() => {});
  const latest = useRef<PeopleDirectory | null>(null);

  useEffect(() => {
    let active = true;
    let pending = false;
    async function sync() {
      if (pending || !active) return;
      pending = true;
      setSyncing(true);
      setError("");
      try {
        const result = await syncPeopleDirectory(userId);
        if (!active) return;
        // Preserve references when nothing changed so the map stays mounted.
        const next = latest.current && JSON.stringify(latest.current) === JSON.stringify(result) ? latest.current : result;
        latest.current = next;
        setData(next);
      } catch (cause) {
        if (active) {
          const message = cause instanceof Error ? cause.message : "People could not be synced.";
          if (message.includes("session has changed")) { latest.current = null; setData(null); }
          setError(message);
        }
      } finally {
        pending = false;
        if (active) setSyncing(false);
      }
    }
    refresh.current = () => { void sync(); };
    void (async () => {
      const cached = await readPeopleCache(userId);
      if (!active) return;
      setPersist(peopleCacheEnabled(userId));
      if (cached) { latest.current = cached.data; setData(cached.data); }
      if (!cached || Date.now() - cached.savedAt > 60000) await sync();
    })();
    const onChange = () => { void sync(); };
    window.addEventListener("people-directory-changed", onChange);
    return () => {
      active = false;
      window.removeEventListener("people-directory-changed", onChange);
    };
  }, [userId]);

  async function togglePersistence(enabled: boolean) {
    setPeopleCacheEnabled(userId, enabled);
    setPersist(enabled);
    if (!enabled) await clearPeopleCache(userId);
    else if (latest.current) await writePeopleCache(userId, latest.current);
  }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500 dark:text-slate-400">
      <span role="status">{syncing ? "Syncing People…" : data ? "People ready" : "Loading People…"}</span>
      <button type="button" onClick={() => refresh.current()} disabled={syncing}
        className="rounded-lg border border-slate-300 px-3 py-2 font-medium dark:border-slate-700">Refresh People</button>
    </div>
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={persist} onChange={(event) => void togglePersistence(event.target.checked)} className="mt-1" />
      <span>Keep People on this device for faster loading
        <span className="block text-xs text-slate-500 dark:text-slate-400">On by default for faster loading. Turn off on shared devices. Names, addresses and map locations are stored locally until cleared or signed out.</span>
      </span>
    </label>
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    {data ? <ContactsList {...data} /> : !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}
  </div>;
}
