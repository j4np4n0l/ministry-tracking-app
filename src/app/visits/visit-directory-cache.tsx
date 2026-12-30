"use client";
import { schedulePageRefresh } from "@/lib/people-device-cache";

import { startTransition, useEffect, useRef, useState } from "react";
import { directoryRevision, readPageSnapshot, writePageSnapshot } from "@/lib/people-device-cache";
import { visitSnapshots as snapshots, type VisitDirectory as Directory } from "@/lib/visit-device-cache";
import { loadVisitDirectory } from "./visit-directory-action";
import VisitsList from "./visits-list";

export default function VisitDirectoryCache({ userId, role }: { userId: string; role: string }) {
  const [data, setData] = useState<Directory | null>(null);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [version, setVersion] = useState(0);
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    let active = true;
    let cancelRefresh = () => {};
    let pending = false;
    async function sync() {
      if (pending || !active) return;
      pending = true;
      setSyncing(true);
      setError("");
      const startedRevision = directoryRevision();
      try {
        const next = await loadVisitDirectory(userId);
        if (startedRevision !== directoryRevision()) return;
        if (!active) return;
        const previous = snapshots.get(userId)?.data;
        const result = previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
        if (previous && result !== previous) setVersion((value) => value + 1);
        const revision = directoryRevision();
        snapshots.set(userId, { data: result, savedAt: Date.now(), revision });
        void writePageSnapshot("visits", `${userId}:${role}`, result, revision);
        startTransition(() => setData(result));
      } catch {
        if (active) setError("Visits could not be synced. Please retry.");
      } finally {
        pending = false;
        if (active) setSyncing(false);
      }
    }
    refresh.current = () => { void sync(); };
    void (async () => {
      const inMemory = snapshots.get(userId);
      const cached = inMemory ?? await readPageSnapshot<Directory>("visits", `${userId}:${role}`);
      if (!active) return;
      if (cached) {
        snapshots.set(userId, { ...cached, revision: directoryRevision() });
        setData(cached.data);
      }
      if (cached && Date.now() - cached.savedAt > 60000) cancelRefresh = schedulePageRefresh(() => void sync());
      else if (!cached) void sync();
    })();
    const changed = () => { void sync(); };
    window.addEventListener("people-directory-changed", changed);
    return () => { cancelRefresh(); active = false; window.removeEventListener("people-directory-changed", changed); };
  }, [userId, role]);

  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-3 text-sm text-slate-500 dark:text-slate-400">
      <span role="status">{syncing ? "Syncing Visits…" : data ? "Visits ready" : "Loading Visits…"}</span>
      <button type="button" onClick={() => refresh.current()} disabled={syncing}
        className="rounded-lg border border-slate-300 px-3 py-2 font-medium dark:border-slate-700">Refresh Visits</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    {data ? <VisitsList key={version} initialVisits={data.visits} contacts={data.contacts} publishers={data.publishers}
      currentUserId={userId} role={role} initialStats={data.initialStats} /> :
      !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}
  </div>;
}
