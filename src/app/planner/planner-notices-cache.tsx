"use client";
import FollowUpNotifications from "@/components/planner/follow-up-notifications";
import { loadPlannerNotices } from "./planner-action";
import { useSavedPage } from "@/lib/use-saved-page";
export default function PlannerNoticesCache({ userId, role }: { userId: string; role: string }) {
  const { data, error, syncing, refresh } = useSavedPage("planner-followups", `${userId}:${role}`, () => loadPlannerNotices(userId));
  return <div className="space-y-3">
    <div className="flex justify-end"><button type="button" disabled={syncing} onClick={() => void refresh()} className="rounded-lg border px-3 py-2 text-sm">Refresh Follow-Ups</button></div>
    {error && <p role="alert">{error}</p>}
    {data ? <FollowUpNotifications ownerId={userId} notices={data} /> : !error && <div className="h-24 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}
  </div>;
}
