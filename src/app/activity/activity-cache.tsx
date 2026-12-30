"use client";
import Link from "next/link";
import { useSavedPage } from "@/lib/use-saved-page";
import { loadActivity } from "./activity-action";
type Entry = { id: number; actor_name: string | null; action: string; resource: string; record_id: string | null; created_at: string; subject_name?: string | null; requester_name?: string | null };
const resources: Record<string, string> = {
  profiles: "publisher", contacts: "person", visits: "visit", territories: "territory",
  groups: "group", territory_history: "territory work", visit_participants: "visit participant",
  sensitive_change_requests: "account request", deletion_requests: "deletion request", profile_change_requests: "profile request",
  congregation_name_requests: "congregation request", congregation_settings: "congregation settings",
};
const actions: Record<string, string> = { insert: "Created", update: "Updated", delete: "Deleted", created: "Created", updated: "Updated", deleted: "Deleted" };
function describe(entry: Entry) {
  const action = actions[entry.action] ?? entry.action
    .replace("publisher.create", "publisher creation").replace("publisher.edit", "publisher edit")
    .replace("publisher.delete", "publisher deletion").replace("publisher.pin", "PIN reset")
    .replace("publisher.group", "group change").replaceAll("_", " ");
  return `${action} · ${resources[entry.resource] ?? entry.resource.replaceAll("_", " ")}`;
}

export default function ActivityCache({ userId, role, page }: { userId: string; role: string; page: number }) {
  const { data: snapshot, error, syncing, refresh } = useSavedPage("activity", `${userId}:${role}:${page}`, () => loadActivity(userId, page));
  const data = snapshot?.data ?? [];
  const hasNext = snapshot?.hasNext ?? false;
  const detailsPending = snapshot?.detailsPending ?? false;
  return <><div className="mb-4 flex justify-end"><button type="button" disabled={syncing} onClick={() => void refresh()} className="rounded-lg border px-3 py-2 text-sm">Refresh Activity</button></div>
  {!snapshot && !error ? <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" /> : <>
  {error && <p role="alert">{error}</p>}
    <section className="mx-auto max-w-5xl space-y-4">
      <header><h2 className="text-2xl font-bold">Activity log</h2><p className="mt-1 text-sm text-slate-500">{role === "admin" ? "Workspace activity across all users." : "Your recorded activity."}</p></header>
      
      {detailsPending && <p className="text-sm text-amber-700 dark:text-amber-300">Run the activity details SQL to enable names in new entries.</p>}
      {!error && !data?.length && <p className="text-sm text-slate-500">No activity recorded yet.</p>}
      <div className="divide-y rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">{data?.map((entry) => <article key={entry.id} className="p-4">
        <p className="font-medium capitalize">{describe(entry)}</p>
        <div className="mt-2 space-y-1 text-sm text-slate-600 dark:text-slate-300">
          {entry.resource !== "visits" && <p>Affected record · <strong>{entry.subject_name || "Name unavailable"}</strong></p>}
          {entry.resource === "visits" && !entry.subject_name && <p>Visit for · <strong>Name unavailable</strong></p>}
          {entry.resource === "visits" && entry.subject_name && <p>Visit for · <strong>{entry.subject_name}</strong></p>}
          <p>Performed by · <strong>{entry.actor_name ?? "Former user"}</strong></p>
          {entry.requester_name && entry.requester_name !== entry.actor_name && <p>Requested by · <strong>{entry.requester_name}</strong></p>}
        </div>
        <p className="mt-2 text-xs text-slate-500">{new Date(entry.created_at).toLocaleString("en-PH")}</p>
      </article>)}</div>
      <nav aria-label="Activity pagination" className="flex gap-4 text-sm">{page > 1 && <Link className="underline" href={`/activity?page=${page - 1}`}>Previous</Link>}<span>Page {page}</span>{hasNext && <Link className="underline" href={`/activity?page=${page + 1}`}>Next</Link>}</nav>
    </section>
  </>}</>;
}
