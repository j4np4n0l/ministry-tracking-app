"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Pagination, usePagination } from "@/components/pagination";
import { followUpColorClasses, type FollowUpColor } from "@/lib/follow-up-status";

export type FollowUpNotice = {
  id: string; personId: string; name: string; color: FollowUpColor; label: string; referenceDate: string;
};
type Preferences = { disabled: boolean; read: string[]; cleared: string[] };
const initial: Preferences = { disabled: false, read: [], cleared: [] };

export default function FollowUpNotifications({ ownerId, notices }: { ownerId: string; notices: FollowUpNotice[] }) {
  const router = useRouter();
  const storageKey = `follow-up-notifications:${ownerId}`;
  const [preferences, setPreferences] = useState<Preferences>(initial);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<Preferences>;
          setPreferences({ disabled: parsed.disabled === true,
            read: Array.isArray(parsed.read) ? parsed.read.filter((v): v is string => typeof v === "string") : [],
            cleared: Array.isArray(parsed.cleared) ? parsed.cleared.filter((v): v is string => typeof v === "string") : [] });
        }
      } catch { setStorageError(true); }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  function update(next: Preferences) {
    setPreferences(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setStorageError(false); }
    catch { setStorageError(true); }
  }
  const visible = notices.filter((notice) => !preferences.cleared.includes(notice.id));
  const unread = visible.filter((notice) => !preferences.read.includes(notice.id));
  const pagination = usePagination(visible, 10);
  const markRead = (ids: string[]) => update({ ...preferences, read: [...new Set([...preferences.read, ...ids])] });

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="font-semibold">Follow-Up Notifications</h3>
        <p className="mt-1 text-sm text-slate-500">People assigned to you who are due for a visit.</p></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={preferences.disabled} disabled={!ready}
        onChange={(event) => update({ ...preferences, disabled: event.target.checked })} /> Disable Follow-Up Notifications</label>
    </div>
    {storageError && <p role="alert" className="mt-2 text-sm text-red-600">Notification preferences could not be saved on this device.</p>}
    {!ready ? <p className="mt-3 text-sm text-slate-500">Loading…</p> : preferences.disabled
      ? <p className="mt-3 text-sm text-slate-500">Follow-up notifications are disabled on this device.</p>
      : <>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-500">{unread.length} unread</span>
          <button type="button" disabled={!unread.length} onClick={() => markRead(unread.map((n) => n.id))}
            className="rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40 dark:border-slate-700">Mark All Read</button>
          <button type="button" disabled={!visible.length} onClick={() => update({ ...preferences,
            cleared: [...new Set([...preferences.cleared, ...visible.map((n) => n.id)])] })}
            className="rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40 dark:border-slate-700">Clear All</button>
        </div>
        {!visible.length && <p className="mt-4 text-sm text-slate-500">No follow-up notifications.</p>}
        <ul className="mt-3 space-y-2">{pagination.items.map((notice) => <li key={notice.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <div><Link href={`/contacts/${notice.personId}`} onClick={() => markRead([notice.id])}
            className="font-semibold text-slate-900 hover:underline dark:text-white">{notice.name}</Link>
            <p className="mt-1 text-xs text-slate-500">Last visit or recorded date · {notice.referenceDate}</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-1 text-xs font-medium ${followUpColorClasses[notice.color]}`}>{notice.label}</span>
            {preferences.read.includes(notice.id) ? <span className="text-xs text-slate-500">Read</span> :
              <button type="button" onClick={() => markRead([notice.id])} className="rounded-lg border px-2 py-1 text-xs dark:border-slate-700">Mark Read</button>}
          </div>
        </li>)}</ul>
        {visible.length > 10 && <Pagination {...pagination} />}
      </>}
    <p className="mt-3 text-xs text-slate-500">Read, clear and notification preferences are saved on this device for your account.</p>
  </section>;
}
