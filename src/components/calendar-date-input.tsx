"use client";
import { useId, useRef } from "react";
import { CalendarDays } from "lucide-react";

export function localDateInput() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function CalendarDateInput({ value, onChange, label, id, max, required = false }: {
  value: string; onChange: (value: string) => void; label: string; id?: string; max?: string; required?: boolean;
}) {
  const generatedId = useId();
  const ref = useRef<HTMLInputElement>(null);
  function openCalendar() {
    const input = ref.current;
    if (!input) return;
    try { if (input.showPicker) { input.showPicker(); return; } } catch { /* Keyboard entry remains available. */ }
    input.focus();
  }
  return <div className="relative">
    <input id={id ?? generatedId} ref={ref} type="date" value={value} max={max} required={required}
      aria-label={label} onChange={(event) => onChange(event.target.value)}
      className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-4 pr-12 text-sm outline-none focus:border-accent dark:border-slate-700 dark:bg-slate-950 [&::-webkit-calendar-picker-indicator]:opacity-0" />
    <button type="button" onClick={openCalendar} aria-label={`Open ${label} calendar`}
      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-accent dark:text-slate-400">
      <CalendarDays size={19} aria-hidden="true" />
    </button>
  </div>;
}
