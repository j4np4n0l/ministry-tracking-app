import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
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
export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) redirect("/login");
  const params = await searchParams;
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? "1", 10) || 1));
  const range = [(page - 1) * 20, page * 20] as const;
  let result: { data: Entry[] | null; error: { code: string; message: string } | null } = await supabase.from("activity_log").select("id, actor_name, action, resource, record_id, created_at, subject_name, requester_name").order("id", { ascending: false }).range(...range);
  let detailsPending = false;
  if (result.error && ["42703", "PGRST204"].includes(result.error.code)) {
    detailsPending = true;
    result = await supabase.from("activity_log").select("id, actor_name, action, resource, record_id, created_at").order("id", { ascending: false }).range(...range);
  }
  const hasNext = (result.data?.length ?? 0) > 20;
  const data = (result.data?.slice(0, 20) ?? []) as Entry[];
  const error = result.error;
  if (error) console.error("Activity log query failed", { code: error.code, message: error.message });
  return <AppShell fullName={profile.full_name} role={profile.role} initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
    <section className="mx-auto max-w-5xl space-y-4">
      <header><h2 className="text-2xl font-bold">Activity log</h2><p className="mt-1 text-sm text-slate-500">{profile.role === "admin" ? "Workspace activity across all users." : "Your recorded activity."}</p></header>
      {error && <p role="alert" className="text-sm text-red-600">Could not load the activity log. {error.code ? `Error code: ${error.code}.` : "Please try again."}</p>}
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
      <nav aria-label="Activity pagination" className="flex gap-4 text-sm">{page > 1 && <a className="underline" href={`/activity?page=${page - 1}`}>Previous</a>}<span>Page {page}</span>{hasNext && <a className="underline" href={`/activity?page=${page + 1}`}>Next</a>}</nav>
    </section>
  </AppShell>;
}
