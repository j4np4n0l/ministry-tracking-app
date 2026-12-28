"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { elderWording } from "@/lib/role-label";
import type { AppNotification as Notification } from "@/lib/notification-storage";

function formatWhen(value: string) {
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function NotificationBell() {
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [updateError, setUpdateError] = useState("");
  const [updating, setUpdating] = useState(false);
  const mutation = useRef(0);
  const saving = useRef(false);

  const loadNotifications = useCallback(async () => {
    const version = mutation.current;
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) throw new Error("Notifications could not be loaded.");
      const result = await response.json() as { items: Notification[] };
      if (version === mutation.current && !saving.current) { setItems(result.items); setLoadError(""); }
    } catch { setLoadError("Notifications could not be loaded from app storage."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const refresh = () => void loadNotifications();
    const initial = window.setTimeout(refresh, 0);
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("personal-reminder-updated", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(initial);
      window.removeEventListener("personal-reminder-updated", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [loadNotifications]);

  const unread = items.filter((item) => !item.read_at).length;
  async function markRead(id: string) {
    if (saving.current) return;
    saving.current = true;
    mutation.current += 1;
    setUpdating(true);
    setUpdateError("");
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json", "X-Notification-Action": "read" }, body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error("Could not mark notification read.");
      const result = await response.json() as { items: Notification[] };
      setItems(result.items);
      setLoadError("");
    } catch { setUpdateError("Could not mark notifications as read. Please try again."); }
    finally { saving.current = false; setUpdating(false); }
  }
  async function markAllRead() { await markRead("all"); }

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={unread ? `${unread} unread notifications` : "Notifications"} aria-expanded={open} className="relative rounded-xl border border-slate-200 p-2.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
        <Bell size={19} />
        {unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-red-500 px-1 text-[10px] font-bold text-white dark:border-slate-900">{unread > 99 ? "99+" : unread}</span>}
      </button>

      {open && <div className="fixed right-3 top-16 z-50 mt-2 flex max-h-[calc(100dvh-5.5rem)] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:top-20 sm:max-h-[calc(100dvh-6.5rem)] lg:absolute lg:right-0 lg:top-full">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <h2 className="font-semibold">Notifications</h2>
          <button type="button" onClick={() => void markAllRead()} disabled={unread === 0 || updating} className="inline-flex items-center gap-1 text-xs font-medium text-accent disabled:opacity-40"><CheckCheck size={14} />{updating ? "Saving…" : "Mark all read"}</button>
        </div>
        {updateError && <p role="alert" className="px-4 py-2 text-sm text-amber-700 dark:text-amber-300">{updateError}</p>}
        <div className="min-h-0 max-h-[min(28rem,70dvh)] overflow-y-auto overscroll-contain">
          {loadError ? <p role="alert" className="p-4 text-sm text-amber-700 dark:text-amber-300">{loadError}</p> : loading ? <p className="p-4 text-sm text-slate-500">Loading notifications…</p> : items.length === 0 ? <p className="p-4 text-sm text-slate-500 dark:text-slate-400">You’re all caught up.</p> : items.map((item) => <Link key={item.id} href={item.href || "/settings"} onClick={() => { setOpen(false); if (!item.read_at) void markRead(item.id); }} className={`block border-b border-slate-100 px-4 py-3 last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800 ${item.read_at ? "" : "bg-blue-50/70 dark:bg-blue-950/20"}`}>
            <div className="flex items-start gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read_at ? "bg-transparent" : "bg-accent"}`} /><div className="min-w-0"><p className="text-sm font-semibold">{elderWording(item.title)}</p><p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{elderWording(item.message)}</p><p className="mt-1 text-xs text-slate-500">{formatWhen(item.created_at)}</p></div></div>
          </Link>)}
        </div>
      </div>}
    </div>
  );
}
