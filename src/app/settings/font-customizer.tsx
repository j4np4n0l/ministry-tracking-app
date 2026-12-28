"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { fontOptions, type FontChoice } from "@/lib/font-options";

const families: Record<FontChoice, string> = {
  geist: "var(--font-geist-sans)", lato: "var(--font-lato)",
  playfair: "var(--font-playfair)", "dancing-script": "var(--font-dancing-script)",
};

export default function FontCustomizer({ initialFont }: { initialFont: FontChoice }) {
  const [selected, setSelected] = useState(initialFont);
  const [saved, setSaved] = useState(initialFont);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function save() {
    setBusy(true); setMessage("");
    const client = createClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) { setMessage("Please Sign In Again."); setBusy(false); return; }
    const { error } = await client.from("profiles").update({ font_preference: selected }).eq("id", user.id);
    setBusy(false);
    if (error) { setMessage("Could Not Save Font. Check the Font Database Query."); return; }
    document.documentElement.dataset.font = selected;
    setSaved(selected); setMessage("Font Preference Saved."); router.refresh();
  }

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
    <h2 className="font-semibold">Personal Font</h2>
    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Choose the font used on your account.</p>
    <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {fontOptions.map((font) => <button key={font.value} type="button" aria-pressed={selected === font.value}
        onClick={() => { setSelected(font.value); setMessage(""); }}
        className={`rounded-xl border p-3 text-left ${selected === font.value ? "border-accent bg-accent-soft" : "border-slate-200 dark:border-slate-700"}`}
        style={{ fontFamily: `${families[font.value]}, Arial, sans-serif` }}>
        <span className="block font-semibold">{font.label}</span><span className="mt-1 block text-sm">The quick brown fox</span>
      </button>)}
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" disabled={busy || selected === saved} onClick={() => void save()} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save Font"}</button>
      {message && <p role="status" className="text-sm text-slate-500">{message}</p>}
    </div>
  </section>;
}
