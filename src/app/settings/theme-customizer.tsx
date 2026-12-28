"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ThemeMode = "light" | "dark" | "system";
type Props = { initialAccentColor: string; initialLightAccentColor?: string | null; initialDarkAccentColor?: string | null; initialThemeMode: ThemeMode };

const colors = [
  { name: "Ocean Blue", value: "#2563EB" }, { name: "Emerald", value: "#059669" },
  { name: "Violet", value: "#7C3AED" }, { name: "Rose", value: "#E11D48" },
  { name: "Amber", value: "#D97706" }, { name: "Teal", value: "#0D9488" },
  { name: "Slate", value: "#475569" }, { name: "Indigo", value: "#4F46E5" },
];

function ColorPicker({ mode, value, onChange }: { mode: "Light" | "Dark"; value: string; onChange: (value: string) => void }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
    <h2 className="font-semibold">{mode} Mode Accent Color</h2>
    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Choose the color used for buttons and highlights in {mode.toLowerCase()} mode.</p>
    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {colors.map((color) => <button key={color.value} type="button" aria-pressed={value.toLowerCase() === color.value.toLowerCase()} onClick={() => onChange(color.value)}
        className={`flex items-center gap-3 rounded-xl border p-3 text-sm ${value.toLowerCase() === color.value.toLowerCase() ? "border-accent" : "border-slate-200 dark:border-slate-700"}`}>
        <span className="h-6 w-6 shrink-0 rounded-full" style={{ backgroundColor: color.value }} />{color.name}
      </button>)}
    </div>
    <div className="mt-6">
      <label className="text-sm font-medium" htmlFor={`color-${mode}`}>Custom Color</label>
      <div className="mt-2 flex items-center gap-3"><input id={`color-${mode}`} type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-14 cursor-pointer" /><span className="text-sm">{value}</span></div>
    </div>
    <div className={`mt-6 rounded-xl border p-4 ${mode === "Dark" ? "border-slate-700 bg-slate-950 text-white" : "border-slate-200 bg-slate-50 text-slate-900"}`}>
      <p className="mb-3 text-sm font-medium">{mode} Preview</p>
      <span className="inline-block rounded-lg px-4 py-2 text-sm font-medium text-white" style={{ backgroundColor: value }}>Sample Button</span>
    </div>
  </section>;
}

export default function ThemeCustomizer({ initialAccentColor, initialLightAccentColor, initialDarkAccentColor, initialThemeMode }: Props) {
  const [light, setLight] = useState(initialLightAccentColor || initialAccentColor);
  const [dark, setDark] = useState(initialDarkAccentColor || initialAccentColor);
  const [mode, setMode] = useState<ThemeMode>(initialThemeMode);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function saveSettings() {
    setSaving(true); setMessage("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setMessage("Please sign in again."); setSaving(false); return; }
    const { error } = await supabase.from("profiles").update({
      accent_color: light, light_accent_color: light, dark_accent_color: dark, theme_preference: mode,
    }).eq("id", user.id);
    if (error) setMessage(error.message);
    else {
      window.dispatchEvent(new CustomEvent("theme-settings-updated", { detail: { mode, colors: { light, dark } } }));
      setMessage("Your preferences have been saved.");
    }
    setSaving(false);
  }

  return <div className="mx-auto max-w-3xl space-y-8">
    <div><h1 className="text-2xl font-bold">Appearance</h1><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Customize how your ministry app looks.</p></div>
    <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="font-semibold">Display Mode</h2>
      <div className="mt-4 flex flex-wrap gap-3">{(["light", "dark", "system"] as ThemeMode[]).map((item) => <button key={item} type="button" aria-pressed={mode === item} onClick={() => setMode(item)}
        className={`rounded-lg border px-4 py-2 capitalize ${mode === item ? "border-accent bg-accent-soft text-accent" : "border-slate-200 dark:border-slate-700"}`}>{item}</button>)}</div>
    </section>
    <ColorPicker mode="Light" value={light} onChange={setLight} />
    <ColorPicker mode="Dark" value={dark} onChange={setDark} />
    <div className="flex flex-wrap items-center gap-4">
      <button type="button" onClick={() => void saveSettings()} disabled={saving} className="rounded-lg bg-accent px-5 py-3 font-medium text-white disabled:opacity-50">{saving ? "Saving…" : "Save Preferences"}</button>
      {message && <p role="status" className="text-sm text-slate-500 dark:text-slate-400">{message}</p>}
    </div>
  </div>;
}
