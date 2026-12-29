"use client";

import { useEffect, useState } from "react";
import { roleLabel } from "@/lib/role-label";

type OnlineUser = { user_id: string; full_name: string; role: string; last_seen: string };

export default function OnlineUsers() {
  const [users, setUsers] = useState<OnlineUser[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let pending = false;
    let controller: AbortController | null = null;
    async function refresh() {
      if (document.visibilityState !== "visible" || pending) return;
      pending = true;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 15000);
      try {
        const response = await fetch("/api/online-users", { cache: "no-store", signal: controller.signal });
        const result = await response.json() as { users?: OnlineUser[]; error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load online users.");
        if (active) { setUsers(result.users ?? []); setError(""); }
      } catch (cause) {
        if (active) setError(cause instanceof Error && cause.name !== "AbortError" ? cause.message : "The online list timed out. Please retry.");
      } finally {
        window.clearTimeout(timeout);
        pending = false;
        if (active) setLoading(false);
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30000);
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; controller?.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <h2 className="font-semibold">Currently Online</h2>
    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Super Admin Only · Users active in the last two minutes. Updates every 30 seconds.</p>
    {error ? <p role="alert" className="mt-3 text-sm text-red-600">{error}</p> : loading ? <p className="mt-3 text-sm">Loading…</p> : !users.length ? <p className="mt-3 text-sm">No users currently online.</p> : <ul className="mt-4 space-y-2">{users.map((user) => <li key={user.user_id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700"><span className="h-2.5 w-2.5 rounded-full bg-green-500" /><span className="font-medium">{user.full_name}</span><span className="text-xs text-slate-500">{roleLabel(user.role)}</span></li>)}</ul>}
  </section>;
}
