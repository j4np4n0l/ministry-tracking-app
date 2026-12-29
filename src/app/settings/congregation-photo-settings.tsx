"use client";

import CameraPhotoButton from "@/components/camera-photo-button";
import Image from "next/image";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/confirm-dialog";

export default function CongregationPhotoSettings({ initialPath }: { initialPath: string | null }) {
  const [path, setPath] = useState(initialPath);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  async function change(file?: File) {
    setError(""); setMessage("");
    if (file && (file.size > 5 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type))) {
      setError("Choose a JPEG, PNG or WebP image up to 5 MB."); return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      if (file) body.set("photo", file);
      const response = await fetch("/api/congregation-photo", { method: file ? "POST" : "DELETE", ...(file ? { body } : {}) });
      const result = await response.json() as { path?: string; error?: string };
      if (!response.ok) { setError(result.error ?? "Could not update the photo."); return; }
      setPath(result.path ?? null);
      setMessage(file ? "Congregation photo saved." : "Congregation photo removed.");
      window.dispatchEvent(new Event("congregation-name-updated"));
      router.refresh();
    } catch { setError("Could not update the photo. Please try again."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  return <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
    <h3 className="text-sm font-semibold">Congregation photo</h3>
    <p className="mt-1 text-xs text-slate-500">Used for the workspace logo and browser icon.</p>
    <div className="mt-3 flex flex-wrap items-center gap-3">
      {path && <Image src={`/api/congregation-icon?v=${encodeURIComponent(path)}`} alt="Congregation logo" width={64} height={64} unoptimized className="h-14 w-14 rounded-xl border border-slate-200 object-contain dark:border-slate-700" />}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void change(file); }} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : path ? "Replace photo" : "Add photo"}</button>
      <CameraPhotoButton disabled={busy} onPhoto={(file) => void change(file)} />
      {path && <button type="button" disabled={busy} onClick={() => setConfirmRemove(true)} className="rounded-xl border border-red-300 px-3 py-2 text-sm text-red-600 dark:border-red-900 dark:text-red-400">Remove Photo</button>}
    </div>
    <p className="mt-2 text-xs text-slate-500">JPEG, PNG or WebP · up to 5 MB · compressed automatically</p>
    {message && <p role="status" className="mt-2 text-sm text-emerald-600">{message}</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
    {confirmRemove && <ConfirmDialog title="Remove Congregation Photo?" description="The workspace logo and browser icon will be removed." confirmLabel="Remove Photo" onCancel={() => setConfirmRemove(false)} onConfirm={() => { setConfirmRemove(false); void change(); }} />}
  </div>;
}
