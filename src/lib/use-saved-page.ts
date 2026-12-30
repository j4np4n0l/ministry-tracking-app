"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { directoryRevision, readPageSnapshot, writePageSnapshot } from "@/lib/people-device-cache";

export function useSavedPage<T>(page: string, key: string, load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const active = useRef(false);
  const pending = useRef(false);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);
  const refresh = useCallback(async () => {
    if (!active.current || pending.current) return;
    pending.current = true;
    const revision = directoryRevision();
    setSyncing(true);
    setError("");
    try {
      const next = await loadRef.current();
      if (!active.current || revision !== directoryRevision()) return;
      setData(next);
      void writePageSnapshot(page, key, next, revision);
    } catch {
      if (active.current) setError("This page could not be refreshed. Please retry.");
    } finally {
      pending.current = false;
      if (active.current) setSyncing(false);
    }
  }, [page, key]);
  useEffect(() => {
    active.current = true;
    void (async () => {
      const cached = await readPageSnapshot<T>(page, key);
      if (!active.current) return;
      if (cached) setData(cached.data);
      if (!cached || Date.now() - cached.savedAt > 60000) void refresh();
    })();
    const changed = () => { void refresh(); };
    window.addEventListener("people-directory-changed", changed);
    return () => { active.current = false; window.removeEventListener("people-directory-changed", changed); };
  }, [page, key, refresh]);
  return { data, error, syncing, refresh };
}
