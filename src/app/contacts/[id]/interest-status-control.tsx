"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type InterestStatus = "regular" | "not_interested";

type Props = {
  contactId: string;
  initialStatus: InterestStatus;
};

const selectClass =
  "w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-accent disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950";

export default function InterestStatusControl({ contactId, initialStatus }: Props) {
  const supabase = createClient();
  const [status, setStatus] = useState<InterestStatus>(initialStatus);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleChange(nextStatus: InterestStatus) {
    if (nextStatus === status || saving) return;

    setSaving(true);
    setError("");

    const { error: updateError } = await supabase
      .from("contacts")
      .update({ interest_status: nextStatus })
      .eq("id", contactId);

    if (updateError) {
      setError("Unable to update this person's status. Please try again.");
    } else {
      setStatus(nextStatus);
    }

    setSaving(false);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <select
          aria-label="Interest status"
          value={status}
          disabled={saving}
          onChange={(event) => handleChange(event.target.value as InterestStatus)}
          className={selectClass}
        >
          <option value="regular">Regular</option>
          <option value="not_interested">Not Interested</option>
        </select>
        {saving && <LoaderCircle size={17} className="animate-spin text-slate-400" />}
      </div>
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        This is a manually managed interest status. Not Interested will take priority over activity status on the people map.
      </p>
    </div>
  );
}
