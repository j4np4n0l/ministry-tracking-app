"use client";
import GroupsManager from "./groups-manager";
import { loadGroups } from "./groups-action";
import { useSavedPage } from "@/lib/use-saved-page";
export default function GroupsCache({ userId, role }: { userId: string; role: string }) {
  const { data, error, syncing, refresh } = useSavedPage("groups", `${userId}:${role}`, () => loadGroups(userId));
  return <div className="space-y-4">
    <div className="flex justify-end"><button type="button" disabled={syncing} onClick={() => void refresh()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700">Refresh Groups</button></div>
    {error && <p role="alert">{error}</p>}
    {data ? <GroupsManager key={JSON.stringify(data)} role={role} {...data} loadError={null} /> : !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}
  </div>;
}
