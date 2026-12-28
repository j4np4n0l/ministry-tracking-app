"use client";

import { Download, Printer } from "lucide-react";

export default function ReportActions({ rows, filename }: { rows: string[][]; filename: string }) {
  function download() {
    const csv = rows.map((row) => row.map((value) => {
      const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
      return `"${safe.replace(/"/g, '""')}"`;
    }).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  return <div className="flex flex-wrap gap-2 print:hidden">
    <button type="button" onClick={download} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"><Download size={16} /> Export CSV</button>
    <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"><Printer size={16} /> Print</button>
  </div>;
}
