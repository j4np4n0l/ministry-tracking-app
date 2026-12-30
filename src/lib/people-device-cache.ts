"use client";

import type { PeopleDirectory } from "@/lib/supabase/people-directory";

type Snapshot = { data: PeopleDirectory; savedAt: number };
const memory = new Map<string, Snapshot>();
const pageMemory = new Map<string, { data: unknown; savedAt: number }>();
const requests = new Map<string, Promise<PeopleDirectory>>();
let generation = 0;
let revision = 0;
export function directoryRevision() { return revision; }
const DB = "jw-people-device-cache-v1";
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storage<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("snapshots", mode);
    const request = operation(transaction.objectStore("snapshots"));
    transaction.oncomplete = () => { db.close(); resolve(request.result); };
    transaction.onerror = transaction.onabort = () => { db.close(); reject(transaction.error); };
  });
}

export async function readPeopleCache(id: string): Promise<Snapshot | null> {
  const cached = memory.get(id);
  if (cached) return cached;
  try {
    const snapshot = await storage("readonly", (store) => store.get(id)) as Snapshot | undefined;
    if (snapshot?.data) { memory.set(id, snapshot); return snapshot; }
  } catch { /* Fall back to a network sync. */ }
  return null;
}

export async function writePeopleCache(id: string, data: PeopleDirectory) {
  const snapshot = { data, savedAt: Date.now() };
  memory.set(id, snapshot);
  try { await storage("readwrite", (store) => store.put(snapshot, id)); } catch { /* Memory remains available. */ }
  return snapshot;
}

export function syncPeopleDirectory(id: string): Promise<PeopleDirectory> {
  const existing = requests.get(id);
  if (existing) return existing;
  const current = generation;
  const request = (async () => {
    const response = await fetch("/api/people-directory", { cache: "no-store", signal: AbortSignal.timeout(30000) });
    if (response.status === 401 || response.status === 403 || (response.ok && response.headers.get("X-Viewer-Id") !== id)) {
      await clearPeopleCache(id);
      throw new Error("Your session has changed. Please sign in again.");
    }
    if (!response.ok) throw new Error("People could not be synced. Please retry.");
    const data = await response.json() as PeopleDirectory;
    if (generation !== current) throw new Error("The local cache was cleared.");
    await writePeopleCache(id, data);
    return data;
  })();
  requests.set(id, request);
  void request.finally(() => { if (requests.get(id) === request) requests.delete(id); }).catch(() => {});
  return request;
}

export async function warmPeopleDirectory(id: string) {
  const cached = await readPeopleCache(id);
  if (!cached || Date.now() - cached.savedAt > 60000) await syncPeopleDirectory(id);
}

export async function clearPeopleCache(id?: string) {
  generation++;
  pageMemory.clear();
  requests.clear();
  revision++;
  if (id) memory.delete(id); else memory.clear();
  try {
    await storage("readwrite", (store) => store.clear());
  } catch { /* Storage may be unavailable. */ }
}

export function invalidatePeopleCache() {
  generation++;
  requests.clear();
  revision++;
  for (const snapshot of memory.values()) snapshot.savedAt = 0;
  for (const snapshot of pageMemory.values()) snapshot.savedAt = 0;
  // Keep the last copy available while fresh records are fetched.
  void storage("readwrite", (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      cursor.update({ ...cursor.value, savedAt: 0 });
      cursor.continue();
    };
    return request;
  }).catch(() => {});
  window.dispatchEvent(new Event("people-directory-changed"));
}

// Let the saved page paint before starting a background refresh.
export function schedulePageRefresh(refresh: () => void) {
  let idle: number | undefined;
  let frame = 0;
  const timer = window.setTimeout(() => {
    frame = window.requestAnimationFrame(() => {
      if ("requestIdleCallback" in window) {
        idle = window.requestIdleCallback(refresh, { timeout: 1500 });
      } else refresh();
    });
  }, 800);
  return () => {
    window.clearTimeout(timer);
    window.cancelAnimationFrame(frame);
    if (idle !== undefined && "cancelIdleCallback" in window) window.cancelIdleCallback(idle);
  };
}

// Other read-only page snapshots share the same clearing and sign-out lifecycle.
export async function readPageSnapshot<T>(page: string, userId: string): Promise<{ data: T; savedAt: number } | null> {
  const key = `page:${page}:${userId}`;
  const cached = pageMemory.get(key);
  if (cached) return cached as { data: T; savedAt: number };
  try {
    const snapshot = await storage("readonly", (store) => store.get(key)) as { data: T; savedAt: number } | undefined;
    if (snapshot) { pageMemory.set(key, snapshot); return snapshot; }
  } catch { /* Storage may be unavailable. */ }
  return null;
}

export async function writePageSnapshot<T>(page: string, userId: string, data: T, expectedRevision: number) {
  if (expectedRevision !== revision) return;
  const key = `page:${page}:${userId}`;
  const snapshot = { data, savedAt: Date.now() };
  pageMemory.set(key, snapshot);
  try { await storage("readwrite", (store) => store.put(snapshot, key)); } catch { /* Memory remains available. */ }
}
