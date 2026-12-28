"use client";

import { useEffect, useId, useRef } from "react";

export default function ConfirmDialog({ title, description, confirmLabel = "Confirm", onCancel, onConfirm }: {
  title: string;
  description: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    cancel.current?.focus();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={(event) => { event.preventDefault(); onCancel(); }}
    className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
    <h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>
    <p id={`${id}-description`} className="mt-2 text-sm text-slate-600 dark:text-slate-400">{description}</p>
    <div className="mt-5 flex justify-end gap-2">
      <button ref={cancel} type="button" onClick={onCancel} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium dark:border-slate-700">Cancel</button>
      <button type="button" onClick={onConfirm} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">{confirmLabel}</button>
    </div>
  </dialog>;
}
