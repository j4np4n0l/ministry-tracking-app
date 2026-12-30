"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Search,
  Users,
  MapPin,
  BookOpen,
  UserRound,
  ArrowUpRight,
  CalendarDays,
  List,
  Map,
} from "lucide-react";
import AddContactDialog from "./add-contact-dialog";
import PeopleMap from "./people-map";
import { getFollowUpStatus, followUpColorClasses } from "@/lib/follow-up-status";
import { Pagination, usePagination } from "@/components/pagination";
import { displayAgeRange } from "@/lib/age-range";

type Contact = {
  id: string;
  contact_name: string;
  age: number | null;
  age_range: string | null;
  province: string | null;
  city: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  bible_study: boolean;
  interest_status: string | null;
  assigned_publisher_id: string | null;
  territory_id: string | null;
  created_at: string;
  date_recorded: string | null;
  last_visited: string | null;
  publisher_name: string;
  publisher_link_id: string | null;
  former_publisher_name: string | null;
};

type Props = {
  contacts: Contact[];
  territories: { id: string; name: string; boundary_geojson: unknown }[];
  publishers: {
    id: string;
    full_name: string | null;
  }[];
};

function formatLastVisited(date: string | null, recorded?: string | null) {
  if (!date) return recorded ? `Never visited · Recorded ${new Date(`${recorded.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : "Never visited";
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function PublisherLink({ contact }: { contact: Contact }) {
  if (!contact.assigned_publisher_id && contact.former_publisher_name) return <span className="font-medium text-slate-900 dark:text-white">{contact.publisher_name}</span>;
  if (!contact.assigned_publisher_id) return <span className="font-medium text-red-600 dark:text-red-400">Unassigned</span>;
  return contact.publisher_link_id ? (
    <Link href={`/publishers/${contact.publisher_link_id}`}
      className="relative z-10 font-medium text-slate-900 hover:underline focus-visible:underline dark:text-white">
      {contact.publisher_name}
    </Link>
  ) : <span>{contact.publisher_name}</span>;
}

export default function ContactsList({ contacts, publishers, territories }: Props) {
  const [search, setSearch] = useState("");
  const [selectedCity, setSelectedCity] = useState("all");
  const [studyFilter, setStudyFilter] = useState("all");
  const [followUpFilter, setFollowUpFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"list" | "map">("map");

  const cities = useMemo(() => {
    return Array.from(
      new Set(
        contacts
          .map((contact) => contact.city)
          .filter((city): city is string => Boolean(city))
      )
    ).sort();
  }, [contacts]);

  // Original recorded dates preserve the order of imported People.
  const newestFirstContacts = useMemo(() =>
    [...contacts].sort((a, b) => {
      const recordedA = a.date_recorded?.slice(0, 10) || a.created_at.slice(0, 10);
      const recordedB = b.date_recorded?.slice(0, 10) || b.created_at.slice(0, 10);
      return recordedB.localeCompare(recordedA) || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id);
    }), [contacts]);

  const filteredContacts = useMemo(() => {
    const query = search.trim().toLowerCase();

    return newestFirstContacts.filter((contact) => {
      const matchesSearch =
        !query ||
        [
          contact.contact_name,
          contact.city,
          contact.province,
          contact.address,
          contact.publisher_name,
        ].some((value) => value?.toLowerCase().includes(query));

      const matchesCity =
        viewMode === "map" || selectedCity === "all" || contact.city === selectedCity;

      const matchesStudy =
        studyFilter === "all" ||
        (studyFilter === "yes" && contact.bible_study) ||
        (studyFilter === "no" && !contact.bible_study);

      const isDue = getFollowUpStatus(contact).isOverdue;
      const matchesFollowUp =
        followUpFilter === "all" ||
        (followUpFilter === "needs-follow-up" && isDue) ||
        (followUpFilter === "not-due" && !isDue);

      return matchesSearch && matchesCity && matchesStudy && matchesFollowUp;
    });
  }, [newestFirstContacts, search, selectedCity, studyFilter, followUpFilter, viewMode]);

  const followUpCount = contacts.filter((contact) => getFollowUpStatus(contact).isOverdue).length;
  const pagination = usePagination(filteredContacts, 20, JSON.stringify([search, selectedCity, studyFilter, followUpFilter]));

  return (
    <div className="space-y-6">
      <section>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">People</h1>
            <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
              {contacts.length.toLocaleString()}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage congregation records.
          </p>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="rounded-xl bg-accent-soft p-2 sm:p-3 text-accent">
              <Users size={21} />
            </div>
            <div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Total people</p>
              <p className="text-xl font-bold sm:text-2xl">{contacts.length.toLocaleString()}</p>
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="rounded-xl bg-emerald-50 p-2 sm:p-3 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
              <BookOpen size={21} />
            </div>
            <div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Bible studies</p>
              <p className="text-xl font-bold sm:text-2xl">
                {contacts.filter((contact) => contact.bible_study).length.toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="rounded-xl bg-slate-100 p-2 sm:p-3 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <UserRound size={21} />
            </div>
            <div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Unassigned</p>
              <p className="text-xl font-bold sm:text-2xl">
                {contacts.filter((contact) => !contact.assigned_publisher_id).length.toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setFollowUpFilter((current) => current === "needs-follow-up" ? "all" : "needs-follow-up")}
          aria-pressed={followUpFilter === "needs-follow-up"}
          className={`min-w-0 rounded-2xl border p-2 sm:p-3 text-left transition-colors sm:p-5 dark:border-slate-800 dark:bg-slate-900 ${followUpFilter === "needs-follow-up" ? "border-accent bg-accent-soft" : "border-slate-200 bg-white hover:border-accent/50"}`}
        >
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="rounded-xl bg-amber-50 p-2 sm:p-3 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              <CalendarDays size={21} />
            </div>
            <div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Needs follow-up</p>
              <p className="text-xl font-bold sm:text-2xl">{followUpCount.toLocaleString()}</p>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">People with no visit for 2+ months</p>
        </button>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Choose People view" className="flex items-center gap-2 rounded-2xl border-2 border-accent/35 bg-accent-soft/40 p-2 shadow-sm">
            <span className="px-1 text-xs font-bold uppercase tracking-wide text-accent">View</span>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1 dark:bg-slate-950">
            <button type="button" onClick={() => setViewMode("list")} aria-label="Show People list" aria-pressed={viewMode === "list"} className={`inline-flex min-w-24 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${viewMode === "list" ? "bg-accent text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
              <List size={17} /> List View
            </button>
            <button type="button" onClick={() => setViewMode("map")} aria-label="Show People map" aria-pressed={viewMode === "map"} className={`inline-flex min-w-24 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${viewMode === "map" ? "bg-accent text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
              <Map size={17} /> Map View
            </button>
            </div>
          </div>
          <AddContactDialog publishers={publishers} />
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search
              size={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, city, address, or publisher..."
              className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          {viewMode === "list" && <select
            value={selectedCity}
            onChange={(event) => setSelectedCity(event.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All cities</option>
            {cities.map((city) => (
              <option key={city} value={city}>{city}</option>
            ))}
          </select>}

          <select
            value={studyFilter}
            onChange={(event) => setStudyFilter(event.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All Bible Study Statuses</option>
            <option value="yes">Bible Study</option>
            <option value="no">Return Visit</option>
          </select>

          <select
            value={followUpFilter}
            onChange={(event) => setFollowUpFilter(event.target.value)}
            aria-label="Filter by follow-up status"
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All follow-up statuses</option>
            <option value="needs-follow-up">Needs follow-up</option>
            <option value="not-due">No follow-up due</option>
          </select>
        </div>

        <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
          <span>
            Showing {filteredContacts.length.toLocaleString()} of {contacts.length.toLocaleString()} people · Newest Recorded First
          </span>
          {(search || (viewMode === "list" && selectedCity !== "all") || studyFilter !== "all" || followUpFilter !== "all") && (
            <button
              onClick={() => {
                setSearch("");
                setSelectedCity("all");
                setStudyFilter("all");
                setFollowUpFilter("all");
              }}
              className="font-medium text-accent hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>

        {viewMode === "map" ? <PeopleMap people={filteredContacts} territories={territories} focusPeople={Boolean(search.trim())} /> : <>
        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:block">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-4 font-semibold">Person</th>
                  <th className="px-5 py-4 font-semibold">Location</th>
                  <th className="px-5 py-4 font-semibold">Publisher</th>
                  <th className="px-5 py-4 font-semibold">Bible Study</th>
                  <th className="px-5 py-4 font-semibold">Last visited</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagination.items.map((contact) => {
                  const status = getFollowUpStatus(contact);
                  return <tr key={contact.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-5 py-4">
                      <Link
                        href={`/contacts/${contact.id}`}
                        className="group inline-flex items-center gap-1 font-medium hover:text-accent"
                      >
                        {contact.contact_name}
                        <ArrowUpRight size={14} className="opacity-0 transition-opacity group-hover:opacity-100" />
                      </Link>
                      {displayAgeRange(contact.age_range, contact.age) && (
                        <p className="mt-1 text-xs text-slate-500">Age {displayAgeRange(contact.age_range, contact.age)}</p>
                      )}
                    </td>
                    <td className="px-5 py-4"><p>{contact.city || "—"}</p></td>
                    <td className="px-5 py-4"><PublisherLink contact={contact} /></td>
                    <td className="px-5 py-4">
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                        contact.bible_study
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      }`}>
                        {contact.bible_study ? "Yes" : "No"}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      {formatLastVisited(contact.last_visited, contact.date_recorded)}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${followUpColorClasses[status.color]}`}>{status.label}</span>
                    </td>
                  </tr>
                })}
                {filteredContacts.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center">
                      <p className="font-medium">No people found</p>
                      <p className="mt-1 text-sm text-slate-500">Try changing your search or filters.</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-3 md:hidden">
          {pagination.items.map((contact) => {
            const status = getFollowUpStatus(contact);
            return (
            <article
              key={contact.id}
              className="relative rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-accent/50 dark:border-slate-800 dark:bg-slate-900"
            >
              <Link href={`/contacts/${contact.id}`} aria-label={`Open ${contact.contact_name}`}
                className="absolute inset-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-accent" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-semibold">{contact.contact_name}</h3>
                  {displayAgeRange(contact.age_range, contact.age) && <p className="mt-1 text-xs text-slate-500">Age {displayAgeRange(contact.age_range, contact.age)}</p>}
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                  contact.bible_study
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                }`}>
                  {contact.bible_study ? "Bible Study" : "Return Visit"}
                </span>
              </div>
              <div className="mt-4 space-y-2 text-sm text-slate-500 dark:text-slate-400">
                <div className="flex items-start gap-2">
                  <MapPin size={16} className="mt-0.5 shrink-0" />
                  <span>{[contact.address, contact.city].filter(Boolean).join(", ") || "No address"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <UserRound size={16} className="shrink-0" />
                  <PublisherLink contact={contact} />
                </div>
                <div className="flex items-center gap-2">
                  <CalendarDays size={16} className="shrink-0" />
                  <span>
                    {formatLastVisited(contact.last_visited, contact.date_recorded)}
                  </span>
                </div>
                <span className={`inline-flex w-fit rounded-full px-3 py-1 text-xs font-semibold ${followUpColorClasses[status.color]}`}>
                  {status.label}
                </span>
              </div>
            </article>
            );
          })}
          {filteredContacts.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
              <p className="font-medium">No people found</p>
              <p className="mt-1 text-sm text-slate-500">Try changing your search or filters.</p>
            </div>
          )}
        </div>
        <Pagination {...pagination} />
        </>}
      </section>
    </div>
  );
}
