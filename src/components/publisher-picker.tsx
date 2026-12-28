"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";

export default function PublisherPicker({ publishers, selected, onToggle, disabledId }: {
  publishers: { id: string; full_name: string }[];
  selected: string[];
  onToggle: (id: string) => void;
  disabledId?: string | null;
}) {
  const [query, setQuery] = useState("");
  const filtered = publishers.filter((p) => p.full_name.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-2">
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
      <Search size={16} className="shrink-0 text-slate-500" aria-hidden />
      <input type="search" aria-label="Search publishers" placeholder="Search publishers" value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none" />
      {query && <button type="button" aria-label="Clear publisher search" onClick={() => setQuery("")}><X size={16} /></button>}
    </div>
    <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      {filtered.map((p) => <label key={p.id} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
        <input type="checkbox" checked={selected.includes(p.id)} disabled={p.id === disabledId}
          onChange={() => onToggle(p.id)} className="h-4 w-4 accent-[var(--accent)]" />
        <span>{p.full_name}{p.id === disabledId && <span className="ml-2 text-xs text-slate-500">(You)</span>}</span>
      </label>)}
      {!filtered.length && <p className="p-2 text-sm text-slate-500">{query ? "No publishers found." : "No active publishers available."}</p>}
    </div>
    {selected.length > 0 && <p className="text-xs text-slate-500">{selected.length} selected</p>}
  </div>;
}
