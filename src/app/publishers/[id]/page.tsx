import { isInstallationOwner } from "@/lib/installation-owner";
import ProfileAvatar from "@/components/profile-avatar";
import { AssignedPeopleList, PublisherVisitHistory } from "@/components/publisher-profile-lists";
import { roleLabel } from "@/lib/role-label";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CalendarDays, Map as MapIcon, Users } from "lucide-react";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import PinResetButton from "./pin-reset-button";
import DeletePublisherButton from "./delete-publisher-button";
import EditPublisherButton from "./edit-publisher-button";
import { collectPages } from "@/lib/supabase/collect-pages";

type PageProps = { params: Promise<{ id: string }> };

async function safePages<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  try { return await collectPages(query); }
  catch (error) { return { data: [] as T[], error: { message: error instanceof Error ? error.message : "Unable to load records." } }; }
}

async function fetchIdBatches<T>(ids: string[], query: (batch: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const data: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const result = await query(ids.slice(i, i + 100));
    if (result.error) return { data, error: result.error };
    data.push(...(result.data ?? []));
  }
  return { data, error: null };
}

function formatDate(value: string | null) {
  if (!value) return "Not recorded";
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export default async function PublisherInformationPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");

  const { data: viewer } = await supabase
    .from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();
  if (!viewer?.is_active) redirect("/login");

  const viewerIsOwner = await isInstallationOwner(supabase, user.id);
  const publisherIsOwner = await isInstallationOwner(supabase, id);

  const publisherQuery = await supabase
    .from("profiles")
    .select("id, full_name, first_name, last_name, login_name, photo_path, role, group_id, is_active, created_at")
    .eq("id", id)
    .maybeSingle();
  const fallbackPublisher = publisherQuery.error
    ? (await supabase.from("profiles").select("id, full_name, role, group_id, is_active, created_at").eq("id", id).maybeSingle()).data
    : null;
  const publisher = publisherQuery.data ?? (fallbackPublisher ? { ...fallbackPublisher, login_name: null, first_name: null, last_name: null, photo_path: null } : null);
  const publisherError = publisherQuery.error && !publisher ? publisherQuery.error : null;
  if (publisherError || !publisher || (publisher.role === "circuit_overseer" && viewer.role !== "admin" && user.id !== id)) notFound();

  const [groupResult, peopleResult, createdVisitsResult, participantRowsResult, groupTerritoriesResult, groupsResult] = await Promise.all([
    publisher.group_id
      ? supabase.from("groups").select("id, name").eq("id", publisher.group_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    safePages((from, to) => supabase.from("contacts").select("id, contact_name, city").eq("assigned_publisher_id", publisher.id).eq("is_archived", false).order("contact_name").order("id").range(from, to)),
    safePages((from, to) => supabase.from("visits").select("id").eq("assigned_publisher_id", publisher.id).order("id").range(from, to)),
    safePages((from, to) => supabase.from("visit_participants").select("id, visit_id").eq("publisher_id", publisher.id).order("id").range(from, to)),
    publisher.group_id
      ? supabase.from("territories").select("id, name, status").eq("group_id", publisher.group_id).order("name")
      : Promise.resolve({ data: [], error: null }),
    viewer.role === "admin"
      ? supabase.from("groups").select("id, name").order("name")
      : Promise.resolve({ data: [], error: null }),
  ]);

  const assignedVisits = createdVisitsResult.data ?? [];
  const assignedVisitIds = new Set(assignedVisits.map((visit) => visit.id));
  const visitIds = Array.from(new Set([
    ...assignedVisits.map((visit) => visit.id),
    ...(participantRowsResult.data ?? []).map((participant) => participant.visit_id),
  ]));
  const { data: visitRows, error: visitDetailsError } = await fetchIdBatches(visitIds, (batch) =>
    supabase.from("visits").select("id, contact_id, date_visited, topic, bible_text, remarks, created_at").in("id", batch));
  const allVisits = visitRows.sort((a, b) => b.date_visited.localeCompare(a.date_visited) || b.created_at.localeCompare(a.created_at));

  const visitContactIds = Array.from(new Set((allVisits ?? []).map((visit) => visit.contact_id)));
  const { data: visitContacts, error: visitContactsError } = await fetchIdBatches(visitContactIds, (batch) =>
    supabase.from("contacts").select("id, contact_name").in("id", batch));
  const visitContactNames = new Map<string, string>();
  for (const contact of (visitContacts ?? []) as { id: string; contact_name: string }[]) {
    visitContactNames.set(contact.id, contact.contact_name);
  }
  const lastVisit = allVisits?.[0]?.date_visited ?? null;
  const linkedPeople = peopleResult.data ?? [];
  const linkedTerritories = groupTerritoriesResult.data ?? [];
  const editableGroups = groupsResult.data ?? [];
  const informationError = peopleResult.error || createdVisitsResult.error || participantRowsResult.error || groupTerritoriesResult.error || visitDetailsError || visitContactsError;
  const failedSections = [
    peopleResult.error && "Assigned People",
    (createdVisitsResult.error || visitDetailsError) && "Visits",
    visitContactsError && "Visit People",
    participantRowsResult.error && "Visit Participants",
    groupTerritoriesResult.error && "Territories",
    groupResult.error && "Group",
    groupsResult.error && "Group Options",
  ].filter(Boolean);
  if (informationError) console.error("Publisher information read failed", {
    people: peopleResult.error?.message, visits: createdVisitsResult.error?.message,
    participants: participantRowsResult.error?.message, territories: groupTerritoriesResult.error?.message,
    visitDetails: visitDetailsError?.message,
  });

  return (
    <AppShell
      fullName={viewer.full_name}
      role={viewer.role}
      initialAccentColor={viewer.accent_color || "#2563EB"}
      initialThemeMode={viewer.theme_preference || "system"}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <Link href="/publishers" className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-accent dark:text-slate-400"><ArrowLeft size={16} /> Back to Publishers</Link>

        <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
          <div className="flex min-w-0 items-center gap-4">
            <ProfileAvatar id={publisher.id} path={publisher.photo_path} name={publisher.full_name} className="h-14 w-14 text-lg" />
            <div className="min-w-0">
              <h2 className="truncate text-2xl font-bold tracking-tight">{publisher.full_name}</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{groupResult.data?.name ?? "Not in a group"} · {roleLabel(publisher.role)}</p>
            </div>
          </div>
          <div className="flex w-full max-w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end"><span className={`self-start rounded-full px-3 py-1 text-xs font-semibold sm:self-auto ${publisher.is_active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{publisher.is_active ? "Active" : "Inactive"}</span>{viewer.role === "admin" && <EditPublisherButton role={publisher.role} canManageElders={viewerIsOwner || publisher.role !== "admin"}  publisherId={publisher.id} fullName={publisher.full_name} storedFirstName={publisher.first_name} storedLastName={publisher.last_name} loginName={publisher.login_name} groupId={publisher.group_id} groups={editableGroups} />}<PinResetButton publisherId={publisher.id} publisherName={publisher.full_name} canViewPin={user.id === publisher.id || (viewer.role === "admin" && viewerIsOwner)} canRegeneratePin={viewer.role === "admin" && (!publisherIsOwner || viewerIsOwner)} />{viewer.role === "admin" && user.id !== publisher.id && <DeletePublisherButton publisherId={publisher.id} publisherName={publisher.full_name} isAdminAccount={publisher.role === "admin"} />}</div>
          <p className="w-full text-xs text-slate-500 dark:text-slate-400">Login name: {publisher.login_name ?? "Not set for this existing account"}</p>
          <p className="w-full text-xs text-slate-500 dark:text-slate-400">Publisher since {formatDate(publisher.created_at.slice(0, 10))}</p>
        </header>

        {failedSections.length > 0 && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">Could not load {failedSections.join(", ")}. Refresh the page or contact the installation owner.</p>}

        <section className="grid gap-3 sm:grid-cols-3">
          <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Assigned People</p><p className="mt-1 flex items-center gap-2 text-2xl font-bold"><Users size={20} className="text-accent" />{linkedPeople.length}</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Visits assigned or joined</p><p className="mt-1 flex items-center gap-2 text-2xl font-bold"><CalendarDays size={20} className="text-accent" />{allVisits?.length ?? 0}</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500 dark:text-slate-400">Last visit</p><p className="mt-2 text-lg font-bold">{formatDate(lastVisit)}</p></article>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 font-semibold"><Users size={18} className="text-accent" /> People assigned to {publisher.full_name} ({linkedPeople.length})</h3>
            <AssignedPeopleList people={linkedPeople} />
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <header className="border-b border-slate-100 px-5 py-4 dark:border-slate-800"><h3 className="font-semibold">Visit history</h3><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Visits assigned to this publisher or attended as a partner.</p></header>
          <PublisherVisitHistory visits={allVisits.map((visit) => ({
            id: visit.id, contact_id: visit.contact_id,
            personName: visitContactNames.get(visit.contact_id) ?? "Person record unavailable",
            dateLabel: formatDate(visit.date_visited), assigned: assignedVisitIds.has(visit.id),
            topic: visit.topic, bible_text: visit.bible_text, remarks: visit.remarks,
          }))} />
          </section>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 font-semibold"><MapIcon size={18} className="text-accent" /> Territories linked through group</h3>
            {publisher.group_id ? linkedTerritories.length ? <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">{linkedTerritories.map((territory) => <li key={territory.id} className="flex items-center justify-between gap-3 py-3"><Link href="/territories" className="font-medium hover:text-accent">{territory.name}</Link><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-600 dark:bg-slate-800 dark:text-slate-300">{territory.status}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">No territories are assigned to {groupResult.data?.name ?? "this group"}.</p> : <p className="mt-3 text-sm text-slate-500">This publisher is not in a group, so no group territories are linked.</p>}
        </section>
      </div>
    </AppShell>
  );
}
