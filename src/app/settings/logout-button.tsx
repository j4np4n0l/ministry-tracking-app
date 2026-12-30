"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLocationSharing } from "@/components/location-sharing-provider";
import { clearPeopleCache } from "@/lib/people-device-cache";
import { visitSnapshots } from "@/lib/visit-device-cache";

export default function LogoutButton() {
  const locationSharing = useLocationSharing();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setLoading(true);
    setError("");

    await locationSharing.stop();
    try { await createClient().rpc("clear_user_presence"); } catch { /* Presence expires automatically. */ }
    const { error: signOutError } = await createClient().auth.signOut();
    if (signOutError) {
      setError("Could not sign out. Please try again.");
      setLoading(false);
      return;
    }

    // Remove this site's cached private photos on shared devices where supported.
    await clearPeopleCache();
    visitSnapshots.clear();
    try { await fetch("/api/clear-cache", { method: "POST", cache: "no-store" }); } catch { /* Sign-out still completes. */ }

    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={() => void signOut()} disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950 sm:w-auto">
        <LogOut size={16} />
        {loading ? "Signing out…" : "Log out"}
      </button>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
