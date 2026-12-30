"use client";
import Link from "next/link";
import { useState } from "react";
import { sections, taglishSteps } from "./guide-content";

export default function GuideContent() {
  const [language, setLanguage] = useState<"english" | "taglish">("english");
  function chooseLanguage(value: "english" | "taglish") { setLanguage(value); }
  return (
      <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
        <header>
          <h1 className="text-2xl font-bold">Publisher User Guide</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{language === "taglish" ? "Alamin kung paano gamitin ang JW Field Ministry. Depende sa account role mo ang available actions." : "Learn how to use JW Field Ministry. Available actions depend on your account role."}</p>
        </header>
        <div role="group" aria-label="Guide Language" className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Language</span>
          {(["english", "taglish"] as const).map((option) => <button key={option} type="button"
            aria-pressed={language === option} onClick={() => chooseLanguage(option)}
            className={`rounded-lg border px-3 py-2 text-sm font-medium ${language === option ? "border-accent bg-accent text-white" : "border-slate-300 dark:border-slate-700"}`}>
            {option === "english" ? "English" : "Tagalog (Taglish)"}
          </button>)}
        </div>
        <nav aria-label="Guide Contents" className="flex flex-wrap gap-2">
          {sections.map((section, index) => <a key={section.title} href={`#section-${index}`}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">{section.title}</a>)}
        </nav>
        {sections.map((section, index) => (
          <section key={section.title} id={`section-${index}`}
            className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-semibold">{section.title}</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-700 dark:text-slate-300">
              {(language === "taglish" ? taglishSteps[index] : section.steps).map((step) => <li key={step}>{step}</li>)}
            </ol>
            <Link href={section.href} className="mt-4 inline-block rounded-lg px-3 py-2 text-sm font-medium text-white" style={{ backgroundColor: "var(--accent-color)" }}>{section.action}</Link>
          </section>
        ))}
      </main>
  );
}
