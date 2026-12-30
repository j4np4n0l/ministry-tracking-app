
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import RequestVisitDeletion from "@/components/request-visit-deletion";
import CalendarDateInput from "@/components/calendar-date-input";
import PublisherPicker from "@/components/publisher-picker";
import { Pagination } from "@/components/pagination";
import { useVisitPages } from "./use-visit-pages";
import { VISITS_PER_PAGE } from "@/lib/visit-pagination";
import VisitRecordDialog, { type VisitDetails, type VisitEdit } from "@/components/visit-record-dialog";
import {
  Search,
  Plus,
  CalendarDays,
  Users,
  BookOpen,
  X,
  ChevronDown,
  Loader2,
  MapPin,
  Filter,
} from "lucide-react";

type Contact = {
  id: string;
  contact_name: string;
};

type Publisher = {
  id: string;
  full_name: string;
};

type VisitParticipant = {
  id: string;
  publisher_id: string | null;
  participant_name: string | null;
  profiles: {
    id: string;
    full_name: string;
  } | null;
};

type Visit = {
  id: string;
  contact_id: string;
  date_visited: string;
  topic: string | null;
  bible_text: string | null;
  remarks: string | null;
  created_by: string | null;
  assigned_publisher_id?: string | null;
  created_at: string;
  contacts: {
    id: string;
    contact_name: string;
    city: string | null;
    province: string | null;
  } | null;
  created_by_profile: {
    id: string;
    full_name: string;
  } | null;
  visit_participants: VisitParticipant[];
};

type VisitsListProps = {
  initialVisits: Visit[];
  contacts: Contact[];
  publishers: Publisher[];
  currentUserId: string;
  role: string;
  initialStats: { total: number; month: number; people: number };
};

function getLocalDateString() {
  const date = new Date();
  const offset = date.getTimezoneOffset();

  return new Date(date.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

function formatDate(dateString: string) {
  if (!dateString) return "";

  return new Date(`${dateString}T00:00:00`).toLocaleDateString(
    undefined,
    {
      year: "numeric",
      month: "short",
      day: "numeric",
    }
  );
}

function getVisitPublishers(visit: Visit, publishers?: Publisher[]) {
  const names = new Map<string, { id: string | null; name: string }>();
  const assigned = publishers?.find((p) => p.id === visit.assigned_publisher_id);
  if (assigned) names.set(assigned.id, { id: assigned.id, name: assigned.full_name });
  visit.visit_participants?.forEach((participant) => {
    if (participant.publisher_id && participant.profiles) {
      names.set(participant.publisher_id, { id: participant.publisher_id, name: participant.profiles.full_name });
    } else if (participant.participant_name) {
      names.set(`name-${participant.id}`, { id: null, name: participant.participant_name });
    }
  });
  return Array.from(names.values()).sort((a, b) => Number(b.id === visit.assigned_publisher_id) - Number(a.id === visit.assigned_publisher_id));
}

function PersonLink({ visit }: { visit: Visit }) {
  return visit.contacts ? <Link href={`/contacts/${visit.contact_id}`} className="font-medium text-slate-900 hover:underline dark:text-white">{visit.contacts.contact_name}</Link> : <>Unknown person</>;
}

function PublisherName({ publisher }: { publisher: { id: string | null; name: string } }) {
  return publisher.id ? <Link href={`/publishers/${publisher.id}`} className="text-slate-900 hover:underline dark:text-white">{publisher.name}</Link> : <>{publisher.name}</>;
}

function visitDetails(visit: Visit): VisitDetails {
  return { id: visit.id, personName: visit.contacts?.contact_name ?? "Unknown person",
    date: visit.date_visited, topic: visit.topic, bibleText: visit.bible_text, remarks: visit.remarks,
    creatorId: visit.created_by, publishers: getVisitPublishers(visit) };
}

export default function VisitsList({
  initialVisits,
  contacts,
  publishers,
  currentUserId,
  role,
  initialStats,
}: VisitsListProps) {
  const supabase = createClient();

  const [visits, setVisits] = useState<Visit[]>(initialVisits);
  const [stats, setStats] = useState(initialStats);
  const [page, setPage] = useState(1);
  const { ensurePages, loadingPages, pageError } = useVisitPages(initialStats.total, setVisits);
  const [search, setSearch] = useState("");
  function updateVisit(visit: Visit, edit: VisitEdit) {
    setVisits((current) => current.map((item) => item.id !== visit.id ? item : {
      ...item, date_visited: edit.date, topic: edit.topic, bible_text: edit.bibleText, remarks: edit.remarks,
      visit_participants: [
        ...item.visit_participants.filter((p) => !p.publisher_id),
        ...edit.publisherIds.map((id) => {
          const publisher = publishers.find((p) => p.id === id);
          const existing = item.visit_participants.find((p) => p.publisher_id === id);
          return existing ?? { id: `edited-${id}`, publisher_id: id, participant_name: publisher?.full_name ?? null, profiles: publisher ?? null };
        }),
      ],
    }));
  }
  const [dateFilter, setDateFilter] = useState("all");
  useEffect(() => {
    if (!search.trim() && dateFilter === "all") return;
    const timer = window.setTimeout(() => { void ensurePages(Infinity); }, 250);
    return () => window.clearTimeout(timer);
  }, [search, dateFilter, ensurePages]);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [contactId, setContactId] = useState("");
  const [dateVisited, setDateVisited] = useState(getLocalDateString());
  const [topic, setTopic] = useState("");
  const [bibleText, setBibleText] = useState("");
  const [remarks, setRemarks] = useState("");
  const isOverseer = !publishers.some((p) => p.id === currentUserId);
  const [assignedPublisher, setAssignedPublisher] = useState("");
  const [partnerIds, setPartnerIds] = useState<string[]>([]);

  const availablePartners = useMemo(
    () => publishers.filter((publisher) => publisher.id !== currentUserId),
    [publishers, currentUserId]
  );

  const filteredVisits = useMemo(() => {
    const normalizedSearch = search.toLowerCase().trim();

    return visits.filter((visit) => {
      const publisherNames = getVisitPublishers(visit, publishers).map((publisher) => publisher.name).join(" ");

      const searchableText = [
        visit.contacts?.contact_name ?? "",
        visit.contacts?.city ?? "",
        visit.topic ?? "",
        visit.bible_text ?? "",
        visit.remarks ?? "",
        publisherNames,
      ]
        .join(" ")
        .toLowerCase();

      const matchesSearch =
        !normalizedSearch || searchableText.includes(normalizedSearch);

      const visitDate = new Date(`${visit.date_visited}T00:00:00`);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const daysAgo = Math.floor(
        (today.getTime() - visitDate.getTime()) / 86400000
      );

      let matchesDate = true;

      if (dateFilter === "week") {
        matchesDate = daysAgo >= 0 && daysAgo <= 7;
      } else if (dateFilter === "month") {
        matchesDate = daysAgo >= 0 && daysAgo <= 30;
      } else if (dateFilter === "year") {
        matchesDate =
          visitDate.getFullYear() === today.getFullYear();
      }

      return matchesSearch && matchesDate;
    });
  }, [visits, search, dateFilter, publishers]);
  const filtering = Boolean(search.trim()) || dateFilter !== "all";
  const total = filtering ? filteredVisits.length : stats.total;
  const pages = Math.max(1, Math.ceil(total / VISITS_PER_PAGE));
  const currentPage = Math.min(page, pages);
  const changePage = useCallback((next: number) => {
    const target = Math.max(1, Math.min(pages, next));
    if (filtering) setPage(target);
    else void ensurePages(target).then((loaded) => { if (loaded) setPage(target); });
  }, [pages, filtering, ensurePages]);
  const pagination = {
    page: currentPage, pages, size: VISITS_PER_PAGE, total,
    items: filteredVisits.slice((currentPage - 1) * VISITS_PER_PAGE, currentPage * VISITS_PER_PAGE),
    setPage: changePage,
  };
  const totalVisits = stats.total;
  const visitsThisMonth = stats.month;
  const uniqueContacts = stats.people;

  function resetForm() {
    setContactId("");
    setDateVisited(getLocalDateString());
    setTopic("");
    setBibleText("");
    setRemarks("");
    setPartnerIds([]);
    setAssignedPublisher("");
    setError("");
  }

  function togglePartner(id: string) {
    setPartnerIds((current) =>
      current.includes(id)
        ? current.filter((publisherId) => publisherId !== id)
        : [...current, id]
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");

    if (!contactId) {
      setError("Please select a person.");
      return;
    }

    if (!dateVisited) {
      setError("Please select the visit date.");
      return;
    }

    if (isOverseer && !assignedPublisher) { setError("Select an assigned publisher."); return; }
    setSaving(true);
    const { count: previousVisits, error: countError } = await supabase.from("visits")
      .select("id", { count: "exact", head: true }).eq("contact_id", contactId);

    const overseerResult = isOverseer ? await supabase.rpc("record_overseer_visit", {
      p_contact: contactId, p_date: dateVisited, p_topic: topic, p_bible_text: bibleText,
      p_remarks: remarks, p_assigned: assignedPublisher, p_partners: partnerIds,
    }) : null;
    if (overseerResult?.error) { setError(overseerResult.error.message); setSaving(false); return; }
    const { data: newVisit, error: visitError } = isOverseer
      ? { data: overseerResult?.data, error: null }
      : await supabase
      .from("visits")
      .insert({
        contact_id: contactId,
        date_visited: dateVisited,
        topic: topic.trim() || null,
        bible_text: bibleText.trim() || null,
        remarks: remarks.trim() || null,
        created_by: currentUserId,
        assigned_publisher_id: isOverseer ? assignedPublisher : currentUserId,
      })
      .select(`
        id,
        contact_id,
        date_visited,
        topic,
        bible_text,
        remarks,
        created_by,
        assigned_publisher_id,
        created_at
      `)
      .single();

    if (visitError || !newVisit) {
      setError(visitError?.message ?? "Unable to save the visit.");
      setSaving(false);
      return;
    }

    const selectedPartners = Array.from(new Set([...partnerIds, ...(isOverseer && assignedPublisher ? [assignedPublisher] : [])])).filter((id) => id !== currentUserId);

    if (!isOverseer && selectedPartners.length > 0) {
      const participantRows = selectedPartners.map((publisherId) => ({
        visit_id: newVisit.id,
        publisher_id: publisherId,
      }));

      const { error: participantsError } = await supabase
        .from("visit_participants")
        .insert(participantRows);

      if (participantsError) {
        // Remove the visit if saving its selected partners fails.
        await supabase
          .from("visits")
          .delete()
          .eq("id", newVisit.id);

        setError(
          `The visit could not be saved with its partners: ${participantsError.message}`
        );

        setSaving(false);
        return;
      }
    }

    const selectedContact = contacts.find(
      (contact) => contact.id === contactId
    );

    const currentPublisher = publishers.find(
      (publisher) => publisher.id === currentUserId
    );

    const selectedPartnerProfiles = availablePartners.filter(
      (publisher) => selectedPartners.includes(publisher.id)
    );

    const completeVisit: Visit = {
      ...newVisit,
      contacts: selectedContact
        ? {
            id: selectedContact.id,
            contact_name: selectedContact.contact_name,
            city: null,
            province: null,
          }
        : null,
      created_by_profile: currentPublisher
        ? {
            id: currentPublisher.id,
            full_name: currentPublisher.full_name,
          }
        : null,
      visit_participants: selectedPartnerProfiles.map((publisher) => ({
        id: `new-${publisher.id}`,
        publisher_id: publisher.id,
        participant_name: null,
        profiles: {
          id: publisher.id,
          full_name: publisher.full_name,
        },
      })),
    };

    setVisits((current) =>
      [completeVisit, ...current].sort((a, b) => {
        const dateComparison = b.date_visited.localeCompare(
          a.date_visited
        );

        if (dateComparison !== 0) {
          return dateComparison;
        }

        return b.created_at.localeCompare(a.created_at);
      })
    );
    const today = new Date();
    const month = dateVisited.slice(0, 7) === today.toISOString().slice(0, 7);
    setStats((current) => ({
      total: current.total + 1,
      month: current.month + Number(month),
      people: current.people + Number(!countError && previousVisits === 0),
    }));

    resetForm();
    setShowForm(false);
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Visits
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Record and manage return visits and conversations.
          </p>
        </div>

        <button
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
        >
          <Plus size={18} />
          Record Visit
        </button>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600 dark:bg-blue-950">
              <CalendarDays size={20} />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Total Visits
              </p>
              <p className="text-2xl font-semibold">{totalVisits}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-green-50 p-2 text-green-600 dark:bg-green-950">
              <BookOpen size={20} />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                This Month
              </p>
              <p className="text-2xl font-semibold">{visitsThisMonth}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-purple-50 p-2 text-purple-600 dark:bg-purple-950">
              <Users size={20} />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                People Visited
              </p>
              <p className="text-2xl font-semibold">{uniqueContacts}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Search and filters */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            placeholder="Search people, topics, publishers..."
            className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-blue-500 dark:border-gray-800 dark:bg-gray-900"
          />
        </div>

        <div className="relative sm:w-48">
          <Filter
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <select
            value={dateFilter}
            onChange={(event) => { setDateFilter(event.target.value); setPage(1); }}
            className="w-full appearance-none rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-9 text-sm outline-none focus:border-blue-500 dark:border-gray-800 dark:bg-gray-900"
          >
            <option value="all">All Dates</option>
            <option value="week">Last 7 Days</option>
            <option value="month">Last 30 Days</option>
            <option value="year">This Year</option>
          </select>
          <ChevronDown
            size={16}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
        </div>
      </div>

      {loadingPages && <p role="status" className="text-sm text-slate-500">Loading more visits…</p>}
      {pageError && <p role="alert" className="text-sm text-red-600">{pageError} <button type="button" className="underline" onClick={() => void ensurePages(filtering ? Infinity : page + 1)}>Retry</button></p>}
      {/* Visits list */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        {filteredVisits.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-400 dark:bg-gray-800">
              <CalendarDays size={22} />
            </div>
            <h3 className="font-medium">No visits found</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {search || dateFilter !== "all"
                ? "Try changing your search or date filter."
                : "Record your first visit to get started."}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[850px] table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-[15%]" />
                  <col className="w-[11%]" />
                  <col className="w-[18%]" />
                  <col className="w-[25%]" />
                  <col className={isOverseer ? "w-[31%]" : "w-[18%]"} />
                  {!isOverseer && <col className="w-[13%]" />}
                </colgroup>
                <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Person</th>
                    <th className="px-5 py-3 font-medium">Date</th>
                    <th className="px-3 py-3 font-medium">Topic</th>
                    <th className="px-3 py-3 font-medium">Publishers / Partners</th>
                    <th className="px-3 py-3 font-medium">Notes</th>
                    {!isOverseer && <th className="px-3 py-3 font-medium">Actions</th>}
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {pagination.items.map((visit) => (
                    <tr
                      key={visit.id}
                      className="transition hover:bg-gray-50 dark:hover:bg-gray-800/50"
                    >
                      <td className="px-5 py-4">
                        <div className="font-medium">
                          <PersonLink visit={visit} />
                        </div>
                        {visit.contacts?.city && (
                          <div className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                            <MapPin size={12} />{visit.contacts.city}
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-gray-600 dark:text-gray-300">
                        {formatDate(visit.date_visited)}
                      </td>

                      <td className="break-words px-3 py-4">
                        <div>{visit.topic || "—"}</div>
                        {visit.bible_text && (
                          <div className="mt-1 text-xs text-gray-500">
                            {visit.bible_text}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-4">
                        <div className="flex flex-col items-start gap-1.5">
                          {getVisitPublishers(visit, publishers).map((publisher, index) => (
                            <span
                              key={`${visit.id}-${index}`}
                              className="max-w-full break-words rounded-xl bg-slate-100 px-2.5 py-1 text-xs text-slate-900 dark:bg-slate-800 dark:text-white"
                            >
                              <PublisherName publisher={publisher} />
                              {publisher.id && publisher.id === visit.assigned_publisher_id ? " (Assigned)" : visit.assigned_publisher_id ? " (Partner)" : ""}
                            </span>
                          ))}
                          {getVisitPublishers(visit, publishers).length === 0 && "—"}
                        </div>
                      </td>

                      <td className="break-words px-3 py-4 text-gray-500 dark:text-gray-400">
                        <VisitRecordDialog visit={visitDetails(visit)} availablePublishers={publishers} mode="notes" readOnly={isOverseer} onSaved={(edit) => updateVisit(visit, edit)} />
                      </td>

                      {!isOverseer && <td className="px-3 py-4"><div className="flex flex-wrap gap-2">
                        {!isOverseer && <VisitRecordDialog visit={visitDetails(visit)} availablePublishers={publishers} onSaved={(edit) => updateVisit(visit, edit)} />}
                        {!isOverseer && <RequestVisitDeletion direct={role === "ministerial_servant" || role === "admin"}
                          visitId={visit.id}
                          personName={visit.contacts?.contact_name ?? "Unknown person"}
                          dateVisited={formatDate(visit.date_visited)}
                        />}
                      </div></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="divide-y divide-gray-100 dark:divide-gray-800 lg:hidden">
              {pagination.items.map((visit) => {
                const publisherNames = getVisitPublishers(visit, publishers);

                return (
                  <div key={visit.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-medium">
                          <PersonLink visit={visit} />
                        </h3>
                        <p className="mt-1 text-xs text-gray-500">
                          {formatDate(visit.date_visited)}
                        </p>
                      </div>

                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-900 dark:bg-slate-800 dark:text-white">
                        Visit
                      </span>
                    </div>

                    {visit.topic && (
                      <div>
                        <p className="text-xs text-gray-500">Topic</p>
                        <p className="mt-0.5 text-sm">{visit.topic}</p>
                      </div>
                    )}

                    {visit.bible_text && (
                      <div>
                        <p className="text-xs text-gray-500">Bible Text</p>
                        <p className="mt-0.5 text-sm">{visit.bible_text}</p>
                      </div>
                    )}

                    <div>
                      <p className="mb-1 text-xs text-gray-500">
                        Publishers
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {publisherNames.map((publisher, index) => (
                          <span
                            key={`${visit.id}-${index}`}
                            className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-900 dark:bg-slate-800 dark:text-white"
                          >
                            <PublisherName publisher={publisher} />
                            {publisher.id && publisher.id === visit.assigned_publisher_id ? " (Assigned)" : visit.assigned_publisher_id ? " (Partner)" : ""}
                          </span>
                        ))}
                        {publisherNames.length === 0 && (
                          <span className="text-sm">—</span>
                        )}
                      </div>
                    </div>

                    <div><p className="text-xs text-gray-500">Notes</p>
                      <VisitRecordDialog visit={visitDetails(visit)} availablePublishers={publishers} mode="notes" readOnly={isOverseer} onSaved={(edit) => updateVisit(visit, edit)} />
                    </div>
                    {!isOverseer && <VisitRecordDialog visit={visitDetails(visit)} availablePublishers={publishers} onSaved={(edit) => updateVisit(visit, edit)} />}

                    {!isOverseer && <RequestVisitDeletion direct={role === "ministerial_servant" || role === "admin"}
                      visitId={visit.id}
                      personName={visit.contacts?.contact_name ?? "Unknown person"}
                      dateVisited={formatDate(visit.date_visited)}
                    />}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <Pagination {...pagination} />

      {/* Record visit modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setShowForm(false);
            }
          }}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-xl dark:bg-gray-900">
            <div className="sticky top-0 flex items-center justify-between border-b border-gray-200 bg-white px-5 py-4 dark:border-gray-800 dark:bg-gray-900">
              <div>
                <h2 className="text-lg font-semibold">Record Visit</h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  Record a visit and the publishers who participated.
                </p>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={() => setShowForm(false)}
                className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-800"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-5">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}

              {/* Person */}
              <div>
                <label className="mb-1.5 block text-sm font-medium">
                  Person <span className="text-red-500">*</span>
                </label>

                <select
                  required
                  value={contactId}
                  onChange={(event) => setContactId(event.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-950"
                >
                  <option value="">Select a person</option>
                  {contacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.contact_name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Date */}
              <div>
                <label className="mb-1.5 block text-sm font-medium">
                  Date Visited <span className="text-red-500">*</span>
                </label>

                <CalendarDateInput label="Date visited" required max={getLocalDateString()} value={dateVisited} onChange={setDateVisited} />
              </div>

              {isOverseer ? <label className="block text-sm font-medium">Assigned publisher<select required value={assignedPublisher} onChange={(event) => setAssignedPublisher(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"><option value="" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Select publisher</option>{publishers.map((p) => <option key={p.id} value={p.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">{p.full_name}</option>)}</select></label> :
              /* Assigned publisher */
              <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-950/40">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
                  Recorded by
                </p>
                <p className="mt-1 text-sm font-semibold text-blue-900 dark:text-blue-100">
                  {publishers.find(
                    (publisher) => publisher.id === currentUserId
                  )?.full_name ?? "Current publisher"}
                </p>
                <p className="mt-1 text-xs text-blue-700 dark:text-blue-300">
                  Automatically assigned from your account.
                </p>
              </div>

              }
              {/* Partners */}
              <div>
                <label className="mb-1.5 block text-sm font-medium">
                  Partners
                </label>

                <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
                  Select other publishers who participated in this visit.
                </p>

                <PublisherPicker publishers={availablePartners} selected={partnerIds} onToggle={togglePartner} />
              </div>

              {/* Topic */}
              <div>
                <label className="mb-1.5 block text-sm font-medium">
                  Topic
                </label>

                <input
                  type="text"
                  value={topic}
                  onChange={(event) => setTopic(event.target.value)}
                  placeholder="What was discussed?"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-950"
                />
              </div>

              {/* Bible text */}
              <div>
                <label className="mb-1.5 block text-sm font-medium">
                  Bible Text
                </label>

                <input
                  type="text"
                  value={bibleText}
                  onChange={(event) => setBibleText(event.target.value)}
                  placeholder="e.g. John 3:16"
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-950"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="mb-1.5 block text-sm font-medium">
                  Notes
                </label>

                <textarea
                  rows={3}
                  value={remarks}
                  onChange={(event) => setRemarks(event.target.value)}
                  placeholder="Additional details about the visit..."
                  className="w-full resize-none rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-950"
                />
              </div>

              {/* Actions */}
              <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 dark:border-gray-800 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving && <Loader2 size={16} className="animate-spin" />}
                  {saving ? "Saving..." : "Save Visit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
