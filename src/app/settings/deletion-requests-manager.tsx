
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import SensitiveApprovals from "./sensitive-approvals";
import MinistryApprovals from "./ministry-approvals";
import { useRouter } from "next/navigation";
import { elderWording } from "@/lib/role-label";
import { createClient } from "@/lib/supabase/client";
import {
  RefreshCw,
  Trash2,
  Check,
  X,
  Image as ImageIcon,
  ClipboardCheck,
} from "lucide-react";

type DeletionRequest = {
  id: string;
  record_type: string;
  record_id: string;
  requested_by: string | null;
  reason: string | null;
  status: string;
  created_at: string;
  failure_reason: string | null;
  photo_path: string | null;
  record_name: string;
  requester_name: string;
};
type ProfileChangeRequest = {
  id: string;
  requested_by: string;
  requested_full_name: string;
  requested_email?: string | null;
  email_change_included?: boolean;
  created_at: string;
  requester_name: string;
};
type CongregationRequest = { id: string; requested_by: string | null; requested_name: string; created_at: string; requester_name: string };

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function DeletionRequestsManager({ viewerId }: { viewerId: string }) {
  const [accountCount, setAccountCount] = useState(0);
  const [territoryCount, setTerritoryCount] = useState(0);
  const [refreshToken, setRefreshToken] = useState(0);
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();

  const [requests, setRequests] = useState<DeletionRequest[]>([]);
  const [profileChangeRequests, setProfileChangeRequests] = useState<ProfileChangeRequest[]>([]);
  const [congregationRequests, setCongregationRequests] = useState<CongregationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");

    const [requestResult, profileRequestResult, congregationResult] = await Promise.all([
      supabase
        .from("deletion_requests")
        .select("id, record_type, record_id, requested_by, reason, status, created_at, failure_reason, photo_path")
        .or("status.eq.pending,photo_path.not.is.null")
        .order("created_at", { ascending: false }),
      supabase
        .from("profile_change_requests")
        .select("id, requested_by, requested_full_name, requested_email, email_change_included, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
      supabase.from("congregation_name_requests")
        .select("id, requested_by, requested_name, created_at")
        .eq("status", "pending").order("created_at", { ascending: false }),
    ]);
    const rows = requestResult.data;
    const requestError = requestResult.error;
    const profileRows = profileRequestResult.data;

    if (requestError || profileRequestResult.error || congregationResult.error) {
      setError(requestError?.message || "Could not load approval requests. Apply the database migrations and refresh.");
      setLoading(false);
      return;
    }

    const contactIds = (rows ?? [])
      .filter((row) => row.record_type === "contact")
      .map((row) => row.record_id);

    const visitIds = (rows ?? [])
      .filter((row) => row.record_type === "visit")
      .map((row) => row.record_id);

    const requesterIds = Array.from(
      new Set([
        ...(rows ?? []).map((row) => row.requested_by).filter((id): id is string => Boolean(id)),
        ...(profileRows ?? []).map((row) => row.requested_by),
        ...(congregationResult.data ?? []).map((row) => row.requested_by).filter((id): id is string => Boolean(id)),
      ])
    );

    const [contactsResult, visitsResult, profilesResult] = await Promise.all([
      contactIds.length
        ? supabase
            .from("contacts")
            .select("id, contact_name")
            .in("id", contactIds)
        : Promise.resolve({ data: [], error: null }),
      visitIds.length
        ? supabase
            .from("visits")
            .select("id, topic, date_visited")
            .in("id", visitIds)
        : Promise.resolve({ data: [], error: null }),
      requesterIds.length
        ? supabase
            .from("profiles")
            .select("id, full_name")
            .in("id", requesterIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (contactsResult.error || visitsResult.error || profilesResult.error) {
      setError(
        contactsResult.error?.message ||
          visitsResult.error?.message ||
          profilesResult.error?.message ||
          "Unable to load request details."
      );
      setLoading(false);
      return;
    }

    const contactNames = new Map(
      (contactsResult.data ?? []).map((item) => [
        item.id,
        item.contact_name,
      ])
    );

    const visitNames = new Map(
      (visitsResult.data ?? []).map((item) => [
        item.id,
        `${item.topic || "Visit"}${
          item.date_visited ? ` — ${item.date_visited}` : ""
        }`,
      ])
    );

    const profileNames = new Map(
      (profilesResult.data ?? []).map((item) => [
        item.id,
        item.full_name || "Unknown publisher",
      ])
    );

    setProfileChangeRequests((profileRows ?? []).map((row) => ({
      ...row,
      requester_name: profileNames.get(row.requested_by) || "Unknown publisher",
    })));
    setCongregationRequests((congregationResult.data ?? []).map((row) => ({
      ...row, requester_name: (row.requested_by && profileNames.get(row.requested_by)) || "Unknown elder",
    })));

    setRequests(
      (rows ?? []).map((row) => ({
        ...row,
        record_name:
          row.record_type === "contact"
            ? contactNames.get(row.record_id) || "Contact record"
            : visitNames.get(row.record_id) || "Visit record",
        requester_name:
          (row.requested_by ? profileNames.get(row.requested_by) : null) || "Unknown publisher",
      }))
    );

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadRequests(); }, 0);
    const refresh = () => { void loadRequests(); };
    const channel = supabase.channel("congregation-approval-queue")
      .on("postgres_changes", { event: "*", schema: "public", table: "congregation_name_requests" }, () => {
        void loadRequests();
        router.refresh();
        window.dispatchEvent(new Event("congregation-requests-refreshed"));
      }).subscribe();
    window.addEventListener("congregation-approvals-updated", refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener("congregation-approvals-updated", refresh); void supabase.removeChannel(channel); };
  }, [loadRequests, router, supabase]);

  async function reviewCongregationRequest(request: CongregationRequest, decision: "approved" | "rejected") {
    setBusyId(request.id); setError(""); setNotice("");
    const { error } = await supabase.rpc("review_congregation_name_request", { request_id: request.id, decision });
    if (error) setError(elderWording(error.message));
    else {
      setNotice(`Congregation name request ${decision}.`);
      router.refresh();
      window.dispatchEvent(new Event("congregation-name-updated"));
    }
    await loadRequests();
    window.dispatchEvent(new Event("congregation-requests-refreshed"));
    setBusyId(null);
  }

  async function reviewRequest(
    request: DeletionRequest,
    decision: "approved" | "rejected"
  ) {
    setBusyId(request.id);
    setError("");
    setNotice("");

    const { data, error: reviewError } = await supabase.rpc(
      "review_deletion_request_with_photo",
      {
        request_id: request.id,
        decision,
      }
    );

    if (reviewError) {
      setError(reviewError.message);
      setBusyId(null);
      return;
    }

    const result = data as {
      photo_path?: string | null;
      decision?: string;
    } | null;

    if (decision === "approved" && result?.photo_path) {
      const { error: storageError } = await supabase.storage
        .from("contact-photos")
        .remove([result.photo_path]);

      const { error: cleanupUpdateError } = await supabase.rpc(
        "update_deletion_photo_cleanup",
        {
          request_id: request.id,
          failure: storageError?.message ?? null,
        }
      );

      if (cleanupUpdateError) {
        setError(
          `The record was deleted, but photo cleanup status could not be saved: ${cleanupUpdateError.message}`
        );
      } else if (storageError) {
        setError(
          `The record was deleted, but its photo could not be removed: ${storageError.message}. You can retry below.`
        );
      } else {
        setNotice("Request approved and contact photo removed.");
      }
    } else {
      setNotice(
        decision === "approved"
          ? "Request approved."
          : "Request rejected."
      );
    }

    await loadRequests();
    setBusyId(null);
  }

  async function retryPhotoCleanup(request: DeletionRequest) {
    if (!request.photo_path) return;

    setBusyId(request.id);
    setError("");
    setNotice("");

    const { error: storageError } = await supabase.storage
      .from("contact-photos")
      .remove([request.photo_path]);

    const { error: updateError } = await supabase.rpc(
      "update_deletion_photo_cleanup",
      {
        request_id: request.id,
        failure: storageError?.message ?? null,
      }
    );

    if (updateError) {
      setError(`Unable to update cleanup status: ${updateError.message}`);
    } else if (storageError) {
      setError(`Photo cleanup failed again: ${storageError.message}`);
    } else {
      setNotice("Contact photo successfully removed.");
    }

    await loadRequests();
    setBusyId(null);
  }

  async function reviewProfileChangeRequest(
    request: ProfileChangeRequest,
    decision: "approved" | "rejected"
  ) {
    setBusyId(request.id);
    setError("");
    setNotice("");
    const { error: reviewError } = await supabase.rpc("review_profile_change_request", {
      request_id: request.id,
      decision,
    });
    if (reviewError) {
      setError(reviewError.message.toLocaleLowerCase("en-US").includes("another publisher")
        ? "Another publisher already has that name."
        : reviewError.message);
      setBusyId(null);
      return;
    }
    setNotice(decision === "approved"
      ? `${request.requester_name}’s profile name change was approved.`
      : `${request.requester_name}’s profile name change was rejected.`);
    await loadRequests();
    setBusyId(null);
  }

  const pendingRequests = requests.filter(
    (request) => request.status === "pending"
  );

  const cleanupRequests = requests.filter(
    (request) =>
      request.status === "approved" && Boolean(request.photo_path)
  );
  const totalPendingRequests = pendingRequests.length + profileChangeRequests.length + congregationRequests.length + accountCount + territoryCount;

  function renderRequest(request: DeletionRequest, isPending: boolean) {
    const isBusy = busyId === request.id;

    return (
      <article
        key={request.id}
        className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-slate-900 dark:text-white">
                {request.record_name}
              </h3>

              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs capitalize text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {request.record_type}
              </span>
            </div>

            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {request.requester_name} · {formatDate(request.created_at)}
            </p>

            {request.reason && (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Reason: {request.reason}
              </p>
            )}

            {!isPending && request.failure_reason && (
              <p className="mt-2 break-words text-xs text-amber-700 dark:text-amber-300">
                {request.failure_reason}
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            {isPending ? (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void reviewRequest(request, "approved")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check size={15} />
                  {isBusy ? "Working..." : "Approve"}
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void reviewRequest(request, "rejected")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <X size={15} />
                  Reject
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void retryPhotoCleanup(request)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 px-3 py-2 text-sm font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950"
              >
                <Trash2 size={14} />
                {isBusy ? "Working..." : "Retry cleanup"}
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 dark:border-slate-800 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              <ClipboardCheck size={20} />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">Pending approvals</h2>
                {!loading && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">
                    {totalPendingRequests}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review account, territory, deletion, profile and congregation requests.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => { setRefreshToken((n) => n + 1); void loadRequests(); }}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RefreshCw
              size={14}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        <div className="space-y-3 p-4 sm:p-5">
          {notice && (
            <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              {notice}
            </p>
          )}

          {error && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
              {error}
            </p>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
              <RefreshCw size={16} className="animate-spin" />
              Loading requests...
            </div>
          ) : (<>
            <div className="py-7 text-center" hidden={totalPendingRequests !== 0}>
              <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <Check size={20} />
              </div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                All caught up
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                There are no pending requests.
              </p>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              <SensitiveApprovals viewerId={viewerId} embedded onCount={setAccountCount} refreshToken={refreshToken} />
              <MinistryApprovals role="admin" embedded onCount={setTerritoryCount} refreshToken={refreshToken} />
              {congregationRequests.map((request) => <article key={request.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">Congregation name</h3><span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">Workspace</span></div>
                <p className="mt-1 text-sm">Requested name <strong>{request.requested_name}</strong></p>
                <p className="mt-1 text-xs text-slate-500">{request.requester_name} · {formatDate(request.created_at)}</p>
                {request.requested_by === viewerId ? <p className="mt-3 text-xs text-slate-500">Another elder must review your request.</p> : <div className="mt-3 flex gap-2">
                  <button type="button" disabled={busyId === request.id} onClick={() => void reviewCongregationRequest(request, "approved")} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">Approve</button>
                  <button type="button" disabled={busyId === request.id} onClick={() => void reviewCongregationRequest(request, "rejected")} className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">Reject</button>
                </div>}
              </article>)}
              {pendingRequests.map((request) =>
                renderRequest(request, true)
              )}
              {profileChangeRequests.map((request) => {
                const isBusy = busyId === request.id;
                return (
                  <article key={`profile-${request.id}`} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-slate-900 dark:text-white">{request.requester_name}</h3>
                          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-700 dark:bg-violet-950 dark:text-violet-300">Profile change</span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Requested name: <span className="font-medium">{request.requested_full_name}{request.email_change_included && <span className="block text-xs">Contact email · {request.requested_email || "Removed"}</span>}</span></p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{formatDate(request.created_at)}</p>
                      </div>
                      {request.requested_by === viewerId ? <p className="text-xs text-slate-500">Another elder must review your request.</p> : <div className="flex shrink-0 flex-wrap gap-2">
                        <button type="button" disabled={isBusy} onClick={() => void reviewProfileChangeRequest(request, "approved")} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
                          <Check size={15} />{isBusy ? "Working..." : "Approve"}
                        </button>
                        <button type="button" disabled={isBusy} onClick={() => void reviewProfileChangeRequest(request, "rejected")} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                          <X size={15} />Reject
                        </button>
                      </div>}
                    </div>
                  </article>
                );
              })}
            </div>
          </>)}
        </div>
      </div>

      {cleanupRequests.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20">
          <div className="flex items-center gap-3 border-b border-amber-200 px-4 py-3 dark:border-amber-900 sm:px-5">
            <ImageIcon
              size={18}
              className="text-amber-700 dark:text-amber-300"
            />
            <div>
              <h2 className="text-sm font-semibold">Photo cleanup needed</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Records were deleted, but some photos still need removal.
              </p>
            </div>
            <span className="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900 dark:text-amber-200">
              {cleanupRequests.length}
            </span>
          </div>

          <div className="space-y-3 p-4 sm:p-5">
            {cleanupRequests.map((request) =>
              renderRequest(request, false)
            )}
          </div>
        </div>
      )}
    </section>
  );
}
