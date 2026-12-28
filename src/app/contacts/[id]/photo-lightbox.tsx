"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

type Props = { src: string; alt: string };

export default function PhotoLightbox({ src, alt }: Props) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function close() {
    setOpen(false);
    setZoom(1);
  }

  return (
    <>
      <button type="button" onClick={() => { setZoom(1); setOpen(true); }} aria-label="Preview house or landmark photo" className="group relative block w-full cursor-zoom-in overflow-hidden rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="max-h-[480px] w-full rounded-xl border border-slate-200 bg-slate-50 object-contain transition-opacity group-hover:opacity-90 dark:border-slate-700 dark:bg-slate-950" />
        <span className="absolute bottom-3 right-3 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-white">Click to preview</span>
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-[10000] flex flex-col bg-black/90 p-3 sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
          <div className="flex shrink-0 items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm font-medium text-white">{alt}</p>
            <div className="flex shrink-0 items-center gap-1 rounded-xl border border-white/20 bg-black/40 p-1 text-white">
              <button type="button" onClick={() => setZoom((current) => Math.max(0.5, Number((current - 0.25).toFixed(2))))} aria-label="Zoom out" disabled={zoom <= 0.5} className="rounded-lg p-2 hover:bg-white/10 disabled:opacity-40"><ZoomOut size={19} /></button>
              <span className="min-w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((current) => Math.min(4, Number((current + 0.25).toFixed(2))))} aria-label="Zoom in" disabled={zoom >= 4} className="rounded-lg p-2 hover:bg-white/10 disabled:opacity-40"><ZoomIn size={19} /></button>
              <button type="button" onClick={() => setZoom(1)} aria-label="Reset zoom" className="rounded-lg p-2 hover:bg-white/10"><RotateCcw size={17} /></button>
              <button type="button" onClick={close} aria-label="Close photo preview" className="ml-1 rounded-lg p-2 hover:bg-white/10"><X size={20} /></button>
            </div>
          </div>

          <div className="mt-3 flex min-h-0 flex-1 items-center justify-center overflow-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={alt} draggable={false} style={{ transform: `scale(${zoom})` }} className="max-h-[calc(100vh-6rem)] max-w-[calc(100vw-2rem)] origin-center object-contain transition-transform duration-150" />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
