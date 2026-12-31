"use client";
import { useState } from "react";
import { useSavedPage } from "@/lib/use-saved-page";
import ContactsList from "./contacts-list";
import { loadPeopleStart } from "./people-page-action";

export default function PeopleDirectoryCache({ userId }: { userId: string }) {
  const [version, setVersion] = useState(0);
  const { data, error, syncing, refresh } = useSavedPage("people-page-v1", userId, () => loadPeopleStart(userId));
  return <div className="space-y-4">
    <div className="flex justify-end"><button type="button" disabled={syncing} onClick={() => { void refresh().then(() => setVersion(v => v + 1)); }}
      className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700">Refresh People</button></div>
    {error && <p role="alert">{error}</p>}
    {data ? <ContactsList key={version} userId={userId} initialPage={data.page} publishers={data.publishers} /> :
      !error && <div className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />}
  </div>;
}
