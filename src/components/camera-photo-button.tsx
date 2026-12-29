"use client";

import { Camera } from "lucide-react";
import { useRef } from "react";

export default function CameraPhotoButton({ onPhoto, disabled = false }: { onPhoto: (file: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (file) onPhoto(file);
    }} />
    <button type="button" disabled={disabled} onClick={() => input.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-slate-700"><Camera size={16} /> Take Photo</button>
  </>;
}
