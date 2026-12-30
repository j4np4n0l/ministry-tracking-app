"use client";
import { schedulePageRefresh } from "@/lib/people-device-cache";

import { startTransition, useEffect, useRef, useState } from "react";
import type { PeopleDirectory } from "@/lib/supabase/people-directory";
import { readPeopleCache, syncPeopleDirectory } from "@/lib/people-device-cache";
import ContactsList from "./contacts-list";

export default function PeopleDirectoryCache({ userId }: { userId: string }) {
  const [data, setData] = useState<PeopleDirectory | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const refresh = useRef<() => void>(() => {});
  const latest = useRef<PeopleDirectory | null>(null);

  useEffect(() => {
    let active = true;
    let cancelRefresh = () => {};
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
        startTransition(() => setData(next));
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
      if (cached) { latest.current = cached.data; setData(cached.data); }
      if (cached && Date.now() - cached.savedAt > 60000) cancelRefresh = schedulePageRefresh(() => void sync());
      else if (!cached) await sync();
    })();
    const onChange = () => { void sync(); };
    window.addEventListener("people-directory-changed", onChange);
    return () => {
      cancelRefresh();
      active = false;
      window.removeEventListener("people-directory-changed", onChange);
    };
  }, [userId]);

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-end gap-3 text-sm text-slate-500 dark:text-slate-400">
      <button type="button" onClick={() => refresh.current()} disabled={syncing}
        className="rounded-lg border border-slate-300 px-3 py-2 font-medium dark:border-slate-700">Refresh People</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    {data ? <ContactsList {...data} /> : !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}
  </div>;
}
