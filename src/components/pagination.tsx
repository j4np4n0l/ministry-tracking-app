"use client";

import { useState } from "react";

export function usePagination<T>(items: T[], size: number, filterKey = "") {
  const [selection, setSelection] = useState({ key: filterKey, page: 1 });
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(pages, selection.key === filterKey ? selection.page : 1);
  return {
    page, pages, size, total: items.length,
    items: items.slice((page - 1) * size, page * size),
    setPage: (next: number) => setSelection({ key: filterKey, page: Math.max(1, Math.min(pages, next)) }),
  };
}

export function Pagination({ page, pages, size, total, setPage }: {
  page: number; pages: number; size: number; total: number; setPage: (page: number) => void;
}) {
  const button = "rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium dark:border-slate-700 disabled:opacity-40";
  return <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 py-3">
    <span className="text-sm text-slate-500">{total ? (page - 1) * size + 1 : 0}–{Math.min(page * size, total)} of {total.toLocaleString()}</span>
    <div className="flex items-center gap-2">
      <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span className="text-sm">Page {page} of {pages}</span>
      <button type="button" className={button} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  </nav>;
}
