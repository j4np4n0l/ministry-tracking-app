"use client";

import CameraPhotoButton from "@/components/camera-photo-button";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ProfileAvatar from "@/components/profile-avatar";
import ConfirmDialog from "@/components/confirm-dialog";

export default function ProfilePhotoSettings({ id, name, initialPath }: { id: string; name: string; initialPath: string | null }) {
  const [path, setPath] = useState(initialPath);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const attemptedOptimization = useRef(false);
  useEffect(() => {
    if (!initialPath || /\/v1-[0-9a-f-]+\.webp$/.test(initialPath) || attemptedOptimization.current) return;
    attemptedOptimization.current = true;
    void fetch(`/api/profile-photo/${id}?optimize=1`, { method: "POST" })
      .then(async (response) => {
        const result = await response.json() as { path?: string; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Photo compression failed.");
        if (result.path) { setPath(result.path); router.refresh(); }
      }).catch(() => setError("Could not compress the existing photo. Please try replacing it."));
  }, [id, initialPath, router]);
  async function change(file?: File) {
    setError(""); setMessage("");
    if (file && (file.size > 5 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type))) {
      setError("Choose a JPEG, PNG or WebP image up to 5 MB."); return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      if (file) body.set("photo", file);
      const response = await fetch(`/api/profile-photo/${id}`, { method: file ? "POST" : "DELETE", ...(file ? { body } : {}) });
      const result = await response.json() as { path?: string; error?: string };
      if (!response.ok) { setError(result.error ?? "Could not update the photo."); return; }
      setPath(result.path ?? null);
      setMessage(file ? "Profile photo saved." : "Profile photo removed.");
      router.refresh();
    } catch { setError("Could not update the photo. Please try again."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  return <div className="mt-4 flex flex-wrap items-center gap-4">
    <ProfileAvatar id={id} path={path} name={name} className="h-16 w-16 text-xl" />
    <div className="space-y-2">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void change(file); }} />
      <div className="flex flex-wrap gap-2">
        <CameraPhotoButton disabled={busy} onPhoto={(file) => void change(file)} />
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : path ? "Replace photo" : "Add profile photo"}</button>
        {path && <button type="button" disabled={busy} onClick={() => setConfirmRemove(true)} className="rounded-xl border border-red-300 px-3 py-2 text-sm text-red-600 dark:border-red-900 dark:text-red-400">Remove Photo</button>}
      </div>
      <p className="text-xs text-slate-500">JPEG, PNG or WebP · up to 5 MB · compressed automatically</p>
      {message && <p role="status" className="text-sm text-emerald-600">{message}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
    {confirmRemove && <ConfirmDialog title="Remove Profile Photo?" description="Your current profile photo will be removed." confirmLabel="Remove Photo" onCancel={() => setConfirmRemove(false)} onConfirm={() => { setConfirmRemove(false); void change(); }} />}
  </div>;
}
