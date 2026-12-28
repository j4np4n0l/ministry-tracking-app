"use client";

import { useRef } from "react";
import { CalendarDays } from "lucide-react";

export default function ReportDatePicker({ label, name, value, max }: { label: string; name: string; value: string; max: string }) {
  const inputRef = useRef<HTMLInputElement>(null);

  function openCalendar() {
    const input = inputRef.current;
    if (!input) return;
    try {
      if (typeof input.showPicker === "function") {
        input.showPicker();
        return;
      }
    } catch {
      // Browsers without a supported picker still allow keyboard entry.
    }
    input.focus();
  }

  return <div className="grid gap-1 text-sm font-medium">
    <label htmlFor={`report-${name}`}>{label}</label>
    <div className="relative">
      <input ref={inputRef} id={`report-${name}`} type="date" name={name} defaultValue={value} max={max} required
        onClick={openCalendar}
        className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-10 text-sm dark:border-slate-700 dark:bg-slate-950 [&::-webkit-calendar-picker-indicator]:opacity-0" />
      <button type="button" onClick={openCalendar} aria-label={`Open ${label} calendar`}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-accent dark:text-slate-400">
        <CalendarDays size={17} aria-hidden="true" />
      </button>
    </div>
  </div>;
}
