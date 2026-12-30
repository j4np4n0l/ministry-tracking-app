"use client";
import TerritoriesManager from "./territories-manager";
import { loadTerritories } from "./territories-action";
import { useSavedPage } from "@/lib/use-saved-page";
export default function TerritoriesCache({ userId, groupId, role }: { userId: string; groupId: string | null; role: string }) {
  const { data, error, syncing, refresh } = useSavedPage("territories", `${userId}:${role}:${groupId}`, () => loadTerritories(userId));
  return <div className="space-y-4">
    <div className="flex justify-end"><button type="button" disabled={syncing} onClick={() => void refresh()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700">Refresh Territories</button></div>
    {error && <p role="alert">{error}</p>}
    {data ? <TerritoriesManager key={JSON.stringify(data)} currentUserId={userId} currentGroupId={groupId} role={role} {...data} loadError={null} /> : !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}
  </div>;
}
