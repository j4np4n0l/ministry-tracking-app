
"use client";

import { invalidatePeopleCache } from "@/lib/people-device-cache";

import PublisherPicker from "@/components/publisher-picker";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CalendarPlus, LoaderCircle, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CalendarDateInput from "@/components/calendar-date-input";

type Publisher = {
  id: string;
  full_name: string;
};

type Props = {
  contactId: string;
  publishers: Publisher[];
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950";

function getTodayLocal() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function AddVisitDialog({ contactId, publishers }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingUser, setLoadingUser] = useState(true);
  const [error, setError] = useState("");
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [participantIds, setParticipantIds] = useState<string[]>([]);

  const [form, setForm] = useState({
    date_visited: getTodayLocal(),
    topic: "",
    bible_text: "",
    remarks: "",
  });

  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const isOverseer = Boolean(currentUserId && !publishers.some((p) => p.id === currentUserId));
  const [assignedPublisher, setAssignedPublisher] = useState("");

  // Identify the logged-in publisher.
  useEffect(() => {
    let active = true;

    async function loadCurrentPublisher() {
      setLoadingUser(true);

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (!active) return;

      if (authError || !user) {
        setError("Unable to identify the logged-in publisher. Please sign in again.");
        setLoadingUser(false);
        return;
      }

      setCurrentUserId(user.id);

      // Automatically include the logged-in publisher.
      setParticipantIds((current) => {
        if (!publishers.some((publisher) => publisher.id === user.id)) {
          return current;
        }

        return current.includes(user.id)
          ? current
          : [...current, user.id];
      });

      setLoadingUser(false);
    }

    loadCurrentPublisher();

    return () => {
      active = false;
    };
  }, [supabase, publishers]);

  // Only additional publishers are inserted into visit_participants.
  // The logged-in publisher is already recorded in visits.created_by.
  const partnerPublishers = useMemo(
    () =>
      publishers.filter(
        (publisher) =>
          publisher.id !== currentUserId &&
          participantIds.includes(publisher.id)
      ),
    [publishers, participantIds, currentUserId]
  );

  function closeDialog() {
    if (saving) return;
    setOpen(false);
    setError("");
  }

  function toggleParticipant(id: string) {
    // The logged-in publisher must always remain included.
    if (id === currentUserId) return;

    setParticipantIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!form.date_visited) {
      setError("Please select the visit date.");
      return;
    }

    if (loadingUser || !currentUserId) {
      setError("Unable to identify the logged-in publisher. Please try again.");
      return;
    }

    setSaving(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      if (isOverseer && !assignedPublisher) throw new Error("Select an assigned publisher.");
      // Record the visit with the logged-in account as its creator.
      if (isOverseer) {
        const { error: saveError } = await supabase.rpc("record_overseer_visit", {
          p_contact: contactId, p_date: form.date_visited, p_topic: form.topic,
          p_bible_text: form.bible_text, p_remarks: form.remarks, p_assigned: assignedPublisher,
          p_partners: participantIds.filter((id) => id !== assignedPublisher),
        });
        if (saveError) throw new Error(saveError.message);
        setForm({ date_visited: getTodayLocal(), topic: "", bible_text: "", remarks: "" });
        setParticipantIds([]); setAssignedPublisher(""); setOpen(false); invalidatePeopleCache(); router.refresh();
        return;
      }
      const { data: visit, error: visitError } = await supabase
        .from("visits")
        .insert({
          contact_id: contactId,
          date_visited: form.date_visited,
          topic: form.topic.trim() || null,
          bible_text: form.bible_text.trim() || null,
          remarks: form.remarks.trim() || null,
          created_by: user.id,
          assigned_publisher_id: isOverseer ? assignedPublisher : user.id,
        })
        .select("id")
        .single();

      if (visitError || !visit) {
        throw new Error(visitError?.message || "Unable to save the visit.");
      }

      // Save only the additional publishers, not the visit creator.
      const recordedParticipants = isOverseer
        ? publishers.filter((p) => p.id === assignedPublisher || participantIds.includes(p.id))
        : partnerPublishers;
      if (recordedParticipants.length > 0) {
        const participantRows = recordedParticipants.map((publisher) => ({
          visit_id: visit.id,
          publisher_id: publisher.id,
          participant_name: publisher.full_name,
        }));

        const { error: participantsError } = await supabase
          .from("visit_participants")
          .insert(participantRows);

        if (participantsError) {
          throw new Error(
            `The visit was saved, but the partners could not be saved: ${participantsError.message}`
          );
        }
      }

      setForm({
        date_visited: getTodayLocal(),
        topic: "",
        bible_text: "",
        remarks: "",
      });

      // Keep the logged-in publisher selected for the next visit.
      setParticipantIds(currentUserId ? [currentUserId] : []);

      setOpen(false);
      invalidatePeopleCache(); router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save the visit."
      );
      invalidatePeopleCache(); router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
      >
        <CalendarPlus size={17} />
        Record Visit
      </button>

      {open &&
        mounted &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeDialog();
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-visit-title"
              className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-6 flex items-start justify-between gap-4">
                <div>
                  <h2 id="add-visit-title" className="text-xl font-bold">
                    Record Visit
                  </h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Add the details of this visit.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={saving}
                  aria-label="Close dialog"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="visit-date"
                    className="mb-2 block text-sm font-medium"
                  >
                    Visit date *
                  </label>

                  <CalendarDateInput id="visit-date" label="Visit date" required max={getTodayLocal()}
                    value={form.date_visited} onChange={(value) => setForm((current) => ({ ...current, date_visited: value }))} />
                </div>

                <div>
                  <label
                    htmlFor="visit-topic"
                    className="mb-2 block text-sm font-medium"
                  >
                    Topic discussed
                  </label>

                  <input
                    id="visit-topic"
                    value={form.topic}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        topic: event.target.value,
                      }))
                    }
                    placeholder="e.g. Hope for the future"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="visit-bible-text"
                    className="mb-2 block text-sm font-medium"
                  >
                    Bible text
                  </label>

                  <input
                    id="visit-bible-text"
                    value={form.bible_text}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        bible_text: event.target.value,
                      }))
                    }
                    placeholder="e.g. Revelation 21:4"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="visit-remarks"
                    className="mb-2 block text-sm font-medium"
                  >
                    Notes
                  </label>

                  <textarea
                    id="visit-remarks"
                    rows={4}
                    value={form.remarks}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        remarks: event.target.value,
                      }))
                    }
                    placeholder="Notes about the conversation or next steps..."
                    className={inputClass}
                  />
                </div>

                <div>
                  <p className="mb-2 block text-sm font-medium">
                    Publishers who participated
                  </p>

                  {loadingUser ? (
                    <div className="flex items-center gap-2 rounded-xl border border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-700">
                      <LoaderCircle size={16} className="animate-spin" />
                      Loading publisher information...
                    </div>
                  ) : publishers.length > 0 ? (
                    <>
                    {isOverseer && <label className="mb-3 block text-sm font-medium">Assigned publisher<select required value={assignedPublisher} onChange={(event) => setAssignedPublisher(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"><option value="" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Select publisher</option>{publishers.map((p) => <option key={p.id} value={p.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">{p.full_name}</option>)}</select></label>}
                    <PublisherPicker publishers={publishers} selected={participantIds}
                      onToggle={toggleParticipant} disabledId={currentUserId} />
                    </>
                  ) : (
                    <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500 dark:border-slate-700">
                      No active publishers available.
                    </p>
                  )}

                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Your name is automatically included. You can select other
                    publishers who participated with you.
                  </p>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
                  >
                    {error}
                  </p>
                )}

                <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeDialog}
                    disabled={saving}
                    className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={saving || loadingUser || !currentUserId}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                  >
                    {saving && (
                      <LoaderCircle size={16} className="animate-spin" />
                    )}
                    {saving ? "Saving..." : "Save Visit"}
                  </button>
                </div>
              </form>
            </section>
          </div>,
          document.body
        )}
    </>
  );
}
