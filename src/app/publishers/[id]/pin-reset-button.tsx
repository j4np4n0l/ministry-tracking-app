"use client";

import { useState } from "react";

export default function PinResetButton({ publisherId, publisherName, canViewPin, canRegeneratePin }: { publisherId: string; publisherName: string; canViewPin: boolean; canRegeneratePin: boolean }) {
  const [pin, setPin] = useState("");
  const [loginName, setLoginName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);

  async function requestPin(method: "GET" | "POST") {
    setLoading(true);
    setError("");
    const response = await fetch(`/api/publishers/${publisherId}/pin`, { method });
    const result = await response.json().catch(() => ({})) as { pin?: string; login_name?: string; error?: string };
    if (!response.ok || !result.pin) setError(result.error ?? "Could not load the PIN.");
    else { setPin(result.pin); setLoginName(result.login_name ?? ""); setVisible(true); }
    setLoading(false);
  }

  if (!canViewPin && !canRegeneratePin) return null;

  return <div className="flex w-full flex-col items-stretch gap-2 sm:contents">
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
      {canViewPin && <button type="button" disabled={loading} onClick={() => { if (visible) { setVisible(false); setPin(""); setLoginName(""); setError(""); } else { void requestPin("GET"); } }} className="w-full justify-center rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800 sm:w-auto">{loading ? "Loading…" : visible ? "Hide PIN" : "Show PIN"}</button>}
      {canRegeneratePin && <button type="button" disabled={loading} onClick={() => void requestPin("POST")} className="w-full justify-center rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800 sm:w-auto">{loading ? "Working…" : "Regenerate PIN"}</button>}
    </div>
    {visible && pin && <div role="status" className="w-full rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm dark:border-emerald-900 dark:bg-emerald-950 sm:order-2 sm:basis-full"><p className="text-slate-500 dark:text-slate-400">Sign-in details for {publisherName}</p>{loginName && <p className="mt-1">Login name: <strong className="font-mono">{loginName}</strong></p>}<p className="mt-1">PIN: <strong className="font-mono text-lg tracking-widest">{pin}</strong><button type="button" onClick={() => { void navigator.clipboard?.writeText(`Login name: ${loginName}\nPIN: ${pin}`); }} className="ml-3 underline">Copy</button></p></div>}
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400 sm:order-2 sm:basis-full">{error}</p>}
  </div>;
}
