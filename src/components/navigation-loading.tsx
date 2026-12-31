"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export default function NavigationLoading({ delayed = false }: { delayed?: boolean }) {
  const [visible, setVisible] = useState(!delayed);
  useEffect(() => {
    if (!delayed) return;
    const timer = window.setTimeout(() => setVisible(true), 180);
    return () => window.clearTimeout(timer);
  }, [delayed]);
  if (!visible) return null;
  const screen = <div role="status" aria-live="polite"
    className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/80 text-white">
    <div className="flex flex-col items-center gap-4 rounded-2xl bg-slate-900 px-10 py-8 shadow-xl">
      <span aria-hidden className="h-10 w-10 animate-spin rounded-full border-4 border-slate-600 border-t-white motion-reduce:animate-none" />
      <span className="text-lg font-semibold">Happy Preaching!</span>
    </div>
  </div>;
  return delayed && typeof document !== "undefined" ? createPortal(screen, document.body) : screen;
}
