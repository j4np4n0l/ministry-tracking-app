"use client";

import { useState } from "react";
import { clearPeopleCache } from "@/lib/people-device-cache";
import { visitSnapshots } from "@/lib/visit-device-cache";

export default function ClearCacheSettings() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function clearCache() {
    setBusy(true);
    try {
      const response = await fetch("/api/clear-cache", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error();
      await clearPeopleCache();
      visitSnapshots.clear();
      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(names.filter((name) => name.startsWith("jw-field-ministry-")).map((name) => caches.delete(name)));
      }
      setMessage("Cache clear requested. Reload the page to fetch fresh images. Some browsers may require clearing site cache in browser settings.");
    } catch { setMessage("Could not clear the cache. Please try again or clear this site's cache in your browser settings."); }
    finally { setBusy(false); }
  }
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <h2 className="font-semibold">App Cache</h2>
    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Cached images and saved page records help pages open faster. Clear the cache to remove local copies or if photos or the congregation logo look outdated. This does not delete your account or ministry records.</p>
    <button type="button" disabled={busy} onClick={() => void clearCache()} className="mt-3 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700">{busy ? "Clearing…" : "Clear Cache"}</button>
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
  </section>;
}
