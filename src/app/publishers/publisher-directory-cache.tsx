"use client";
import { schedulePageRefresh } from "@/lib/people-device-cache";

import { startTransition, useEffect, useRef, useState } from "react";
import { directoryRevision, readPageSnapshot, writePageSnapshot } from "@/lib/people-device-cache";
import { loadPublisherDirectory } from "./publisher-directory-action";
import PublishersDirectory from "./publishers-directory";

type Directory = Awaited<ReturnType<typeof loadPublisherDirectory>>;

export default function PublisherDirectoryCache({ userId, role }: { userId: string; role: string }) {
  const [data, setData] = useState<Directory | null>(null);
  const [requestedGroup, setRequestedGroup] = useState("default");
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let active = true;
    let cancelRefresh = () => {};
    let pending = false;
    const key = `${userId}:${role}:${requestedGroup}:v2`;
    async function sync() {
      if (!active || pending) return;
      pending = true;
      const revision = directoryRevision();
      setSyncing(true);
      setError("");
      try {
        const result = await loadPublisherDirectory(userId, requestedGroup);
        if (!active || revision !== directoryRevision()) return;
        startTransition(() => setData((previous) => previous && JSON.stringify(previous) === JSON.stringify(result) ? previous : result));
        void writePageSnapshot("publishers", key, result, revision);
      } catch {
        if (active) setError("Publisher information could not be loaded. Please retry.");
      } finally {
        pending = false;
        if (active) setSyncing(false);
      }
    }
    refresh.current = () => { void sync(); };
    void (async () => {
      const cached = await readPageSnapshot<Directory>("publishers", key);
      if (!active) return;
      if (cached) setData(cached.data);
      if (cached && Date.now() - cached.savedAt > 60000) cancelRefresh = schedulePageRefresh(() => void sync());
      else if (!cached) void sync();
    })();
    const changed = () => { void sync(); };
    window.addEventListener("people-directory-changed", changed);
    return () => { cancelRefresh(); active = false; window.removeEventListener("people-directory-changed", changed); };
  }, [userId, role, requestedGroup]);
  return <div className="space-y-4">
    <div className="flex justify-end"><button type="button" disabled={syncing} onClick={() => refresh.current()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700">Refresh Publishers</button></div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {data ? <PublishersDirectory {...data} groupFilter={requestedGroup === "default" ? data.groupFilter : requestedGroup} onGroupFilterChange={setRequestedGroup} /> : !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}
  </div>;
}
