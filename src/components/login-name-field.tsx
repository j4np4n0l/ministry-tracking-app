"use client";

import { useEffect, useState } from "react";

export default function LoginNameField({ first, last, email = "", value, onChange, exclude, blankKeepsCurrent = false }: {
  first: string; last: string; email?: string; value: string; onChange: (value: string) => void; exclude?: string; blankKeepsCurrent?: boolean;
}) {
  const [suggestion, setSuggestion] = useState<{ key: string; value: string } | null>(null);
  const key = JSON.stringify([first, last, email, exclude]);
  useEffect(() => {
    if (!first.trim() || !last.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch("/api/publishers/login-suggestion", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ first, last, email, exclude }), signal: controller.signal,
      }).then(async (response) => {
        if (!response.ok) return;
        const result = await response.json() as { suggestion: string };
        if (!controller.signal.aborted) setSuggestion({ key, value: result.suggestion });
      }).catch(() => {});
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [first, last, email, exclude, key]);
  const suggested = suggestion?.key === key ? suggestion.value : "";
  return <div>
    <label className="block text-sm font-medium">Login Name
      <input value={value} onChange={(event) => onChange(event.target.value)} maxLength={160}
        placeholder={suggested || "Automatic"} autoComplete="off"
        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950" />
    </label>
    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
      {suggested ? <>Suggested: <strong>{suggested}</strong>. </> : null}{blankKeepsCurrent ? "Leave blank to keep the current login." : "Leave blank for an automatic login name."}
      {suggested && value !== suggested && <button type="button" onClick={() => onChange(suggested)} className="ml-2 font-medium text-accent underline">Use Suggestion</button>}
    </p>
  </div>;
}
