import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  UserRound,
} from "lucide-react";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import PersonalWorkspace from "@/components/planner/personal-workspace";
import AppShell from "@/components/app-shell";
import LocationMap from "@/components/maps/location-map";
import AddVisitDialog from "./add-visit-dialog";
import InterestStatusControl from "./interest-status-control";
import EditContactDialog from "./edit-contact-dialog";
import RequestContactDeletion from "./request-contact-deletion";
import PhotoLightbox from "./photo-lightbox";
import RequestVisitDeletion from "@/components/request-visit-deletion";
import VisitRecordDialog, { type VisitPublisher } from "@/components/visit-record-dialog";
import { getFollowUpStatus, followUpColorClasses } from "@/lib/follow-up-status";
import { findTerritoryForPoint } from "@/lib/territory-geometry";
import { isInstallationOwner } from "@/lib/installation-owner";
import { displayAgeRange } from "@/lib/age-range";

type PageProps = {
  params: Promise<{ id: string }>;
};

function formatDate(value: string | null | undefined) {
  if (!value) return "Not recorded";
  return new Intl.DateTimeFormat("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(`${value.slice(0, 10)}T00:00:00`));
}

export default async function PersonDetailsPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await getCurrentUser();

  if (!user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Account Access Restricted</h1>
          <p className="mt-2 text-gray-500">Please contact your elder.</p>
        </div>
      </main>
    );
  }
  const owner = profile.role === "admin" && await isInstallationOwner(supabase, user.id);

  const { data: person, error: personError } = await supabase
    .from("contacts")
    .select(
      "id, contact_name, age, age_range, province, city, address, image_path, latitude, longitude, bible_study, assigned_publisher_id, former_publisher_name, territory_id, created_at, date_recorded, interest_status"
    )
    .eq("id", id)
    .eq("is_archived", false)
    .maybeSingle();

  if (personError || !person) notFound();

  const [
    { data: publisher },
    { data: visits, error: visitsError },
    { data: publishers },
    { data: territories },
    { data: cities },
  ] = await Promise.all([
    person.assigned_publisher_id
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .eq("id", person.assigned_publisher_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("visits")
      .select("id, date_visited, topic, bible_text, remarks, created_by, assigned_publisher_id")
      .eq("contact_id", id)
      .order("date_visited", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, full_name")
      .neq("role", "circuit_overseer")
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
    supabase.from("territories").select("id, name, boundary_geojson").order("name", { ascending: true }),
    supabase.from("cities").select("name").order("name"),
  ]);

  const visitIds = (visits ?? []).map((visit) => visit.id);
  const participantResult = await (visitIds.length > 0
      ? supabase
          .from("visit_participants")
          .select("visit_id, participant_name, publisher_id")
          .in("visit_id", visitIds)
      : { data: [] });

  const participants = participantResult.data ?? [];
  const participantPublisherIds = Array.from(
    new Set(
      participants
        .map((item) => item.publisher_id)
        .filter((publisherId): publisherId is string => Boolean(publisherId))
    )
  );

  const { data: participantProfiles } = participantPublisherIds.length
    ? await supabase
        .from("profiles")
        .select("id, full_name")
        .neq("role", "circuit_overseer")
        .in("id", participantPublisherIds)
    : { data: [] };

  const participantNameById = new Map(
    (participantProfiles ?? []).map((item) => [
      item.id,
      item.full_name || "Unknown publisher",
    ])
  );

  let photoUrl: string | null = null;
  if (person.image_path) {
    const { data: signedPhoto } = await supabase.storage
      .from("contact-photos")
      .createSignedUrl(person.image_path, 60 * 60);
    photoUrl = signedPhoto?.signedUrl ?? null;
  }

  const hasCoordinates =
    person.latitude !== null &&
    person.latitude !== undefined &&
    person.longitude !== null &&
    person.longitude !== undefined;

  const territory = territories?.find((item) => item.id === person.territory_id)
    ?? (hasCoordinates
      ? findTerritoryForPoint(territories ?? [], Number(person.latitude), Number(person.longitude))
      : null);

  const mapsUrl = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${person.latitude},${person.longitude}`
    : null;

  const lastVisited = visits?.[0]?.date_visited ?? null;
  const followUpStatus = getFollowUpStatus({
    bible_study: person.bible_study,
    interest_status: person.interest_status,
    created_at: person.created_at,
    date_recorded: person.date_recorded,
    last_visited: lastVisited,
  });
  const addressLine =
    [person.address, person.city].filter(Boolean).join(", ") ||
    "Not provided";

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"}
      initialThemeMode={profile.theme_preference || "system"}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/contacts"
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition-colors hover:text-accent dark:text-slate-400"
          >
            <ArrowLeft size={16} />
            Back to People
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {profile.role !== "circuit_overseer" && <EditContactDialog
              contact={person}
              publishers={publishers ?? []}
              currentPhotoUrl={photoUrl}
              cities={(cities ?? []).map((city) => city.name)}
            />}
            <AddVisitDialog contactId={person.id} publishers={publishers ?? []} />
            {profile.role !== "circuit_overseer" && <RequestContactDeletion
              contactId={person.id}
              contactName={person.contact_name}
              direct={owner}
            />}
          </div>
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="h-2 bg-accent" />
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {person.contact_name}
              </h1>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  person.bible_study
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {person.bible_study ? "Bible study" : "Not a Bible study"}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {displayAgeRange(person.age_range, person.age) ? `Age ${displayAgeRange(person.age_range, person.age)}` : "Age not recorded"}
            </p>
            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-sm text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <UserRound size={16} className="text-slate-400" />
                {publisher?.full_name || (person.former_publisher_name ? `${person.former_publisher_name} (Former Publisher)` : "Unassigned")}
              </div>
              <div className="flex items-center gap-2">
                <CalendarDays size={16} className="text-slate-400" />
                Recorded {formatDate(person.date_recorded || person.created_at)}
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${followUpColorClasses[followUpStatus.color]}`}
              >
                {followUpStatus.label}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Last visit: {lastVisited ? formatDate(lastVisited) : "Never visited"}
              </span>
            </div>
          </div>
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">Personal information</h2>
            <div className="mt-5 space-y-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Address
                </p>
                <p className="mt-1 text-sm">{person.address || "Not provided"}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  City / Municipality
                </p>
                <p className="mt-1 text-sm">{person.city || "Not provided"}</p>
              </div>

            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold">Ministry information</h2>
            <div className="mt-5 space-y-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Assigned publisher
                </p>
                <p className="mt-1 text-sm">{publisher?.full_name || (person.former_publisher_name ? `${person.former_publisher_name} (Former Publisher)` : "Unassigned")}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Territory
                </p>
                {territory ? (
                  <Link href="/territories" className="mt-1 inline-flex text-sm font-medium text-accent hover:underline">
                    {territory.name}
                  </Link>
                ) : (
                  <p className="mt-1 text-sm">Not linked to a territory</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Bible study
                </p>
                <p className="mt-1 flex items-center gap-2 text-sm">
                  <BookOpen size={16} className="text-slate-400" />
                  {person.bible_study ? "Yes" : "No"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Location
                </p>
                <p className="mt-1 flex items-start gap-2 text-sm">
                  <MapPin size={16} className="mt-0.5 shrink-0 text-slate-400" />
                  {addressLine}
                </p>
              </div>
            </div>
            <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 className="mb-2 text-sm font-semibold">Interest status</h3>
              {profile.role !== "circuit_overseer" && <InterestStatusControl
                contactId={person.id}
                initialStatus={person.interest_status ?? "regular"}
              />}
            </div>
            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Recorded visits
              </p>
              <p className="mt-1 text-sm">{visits?.length ?? 0}</p>
            </div>
          </div>
        </section>

        <PersonalWorkspace ownerId={user.id} person={{ id: person.id, contact_name: person.contact_name }} />

        <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold">Visit history</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Most recent visits appear first.
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {visits?.length ?? 0} {(visits?.length ?? 0) === 1 ? "visit" : "visits"}
            </span>
          </div>

          {visitsError ? (
            <p className="p-6 text-sm text-red-600 dark:text-red-400">
              Unable to load visit history: {visitsError.message}
            </p>
          ) : visits && visits.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visits.map((visit) => {
                const assigned = (publishers ?? []).find((p) => p.id === visit.assigned_publisher_id);
                const visitPublishers: VisitPublisher[] = [
                  ...(assigned ? [{ id: assigned.id, name: assigned.full_name || "Unknown publisher" }] : []),
                  ...participants.filter((item) => item.visit_id === visit.id && (!assigned || item.publisher_id !== assigned.id) && (!item.publisher_id || participantNameById.has(item.publisher_id)))
                    .map((item) => ({ id: item.publisher_id, name: (item.publisher_id && participantNameById.get(item.publisher_id)) || item.participant_name || "Unknown publisher" })),
                ];
                visitPublishers.sort((a, b) => Number(b.id === visit.assigned_publisher_id) - Number(a.id === visit.assigned_publisher_id));
                const details = { id: visit.id, personName: person.contact_name, date: visit.date_visited,
                  topic: visit.topic, bibleText: visit.bible_text, remarks: visit.remarks,
                  creatorId: visit.created_by, publishers: visitPublishers };
                return (
                  <article key={visit.id} className="space-y-2 px-6 py-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {formatDate(visit.date_visited)}
                      </p>
                      {visit.topic && (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {visit.topic}
                        </span>
                      )}
                    </div>
                    {visit.bible_text && (
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        Bible text: {visit.bible_text}
                      </p>
                    )}
                    <VisitRecordDialog visit={details} availablePublishers={publishers ?? []} mode="notes" readOnly={profile.role === "circuit_overseer"} />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Publishers: {visitPublishers.map((p) => p.name).join(", ") || "Not recorded"}
                    </p>
                    <div className="flex flex-wrap justify-end gap-2">
                      {profile.role !== "circuit_overseer" && <VisitRecordDialog visit={details} availablePublishers={publishers ?? []} />}
                      {profile.role !== "circuit_overseer" && <RequestVisitDeletion direct={profile.role === "ministerial_servant" || profile.role === "admin"}
                        visitId={visit.id}
                        personName={person.contact_name}
                        dateVisited={formatDate(visit.date_visited)}
                      />}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="px-6 py-12 text-center">
              <CalendarDays
                className="mx-auto text-slate-300 dark:text-slate-600"
                size={28}
              />
              <p className="mt-3 font-medium">No visits recorded yet</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Visit records for this person will appear here.
              </p>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <MapPin size={18} className="text-accent" />
                House Location
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Saved map pin for this person&apos;s house or meeting location.
              </p>
            </div>
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Open in Google Maps <ExternalLink size={15} />
              </a>
            )}
          </div>
          {hasCoordinates ? (
            <>
              <LocationMap
                latitude={person.latitude}
                longitude={person.longitude}
                interactive={false}
                height={360}
              />
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Coordinates: {Number(person.latitude).toFixed(6)},{" "}
                {Number(person.longitude).toFixed(6)}
              </p>
            </>
          ) : (
            <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-950">
              <MapPin size={30} className="text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                No map pin saved
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Add a location pin when editing this person&apos;s information so
                publishers can find the house more easily.
              </p>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div className="mb-5">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <ImageIcon size={18} className="text-accent" />
              House / Landmark Photo
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Reference photo to help publishers identify this person&apos;s house or
              a nearby landmark.
            </p>
          </div>
          {photoUrl ? (
            <PhotoLightbox
              src={photoUrl}
              alt={`House or landmark reference for ${person.contact_name}`}
            />
          ) : (
            <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-950">
              <ImageIcon size={32} className="text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                No house or landmark photo added
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                A location reference photo can be added when editing this
                person&apos;s information.
              </p>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
