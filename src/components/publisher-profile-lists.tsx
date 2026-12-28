"use client";

import Link from "next/link";
import { Pagination, usePagination } from "@/components/pagination";

type Person = { id: string; contact_name: string; city: string | null };
type Visit = {
  id: string; contact_id: string; personName: string; dateLabel: string;
  assigned: boolean; topic: string | null; bible_text: string | null; remarks: string | null;
};

export function AssignedPeopleList({ people }: { people: Person[] }) {
  const pagination = usePagination(people, 10);
  return people.length ? <>
    <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
      {pagination.items.map((person) => <li key={person.id} className="py-3">
        <Link href={`/contacts/${person.id}`} className="font-medium hover:text-accent">{person.contact_name}</Link>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{person.city || "No city recorded"}</p>
      </li>)}
    </ul>
    {pagination.pages > 1 && <Pagination {...pagination} />}
  </> : <p className="mt-3 text-sm text-slate-500">No People are assigned to this publisher.</p>;
}

export function PublisherVisitHistory({ visits }: { visits: Visit[] }) {
  const pagination = usePagination(visits, 10);
  return visits.length ? <>
    <ol className="divide-y divide-slate-100 dark:divide-slate-800">
      {pagination.items.map((visit) => <li key={visit.id} className="space-y-1 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href={`/contacts/${visit.contact_id}`} className="font-medium hover:text-accent">{visit.personName}</Link>
          <span className="text-xs text-slate-500">{visit.dateLabel}</span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{visit.assigned ? "Assigned" : "Participated"}{visit.topic ? ` · ${visit.topic}` : ""}</p>
        {visit.bible_text && <p className="text-sm text-slate-600 dark:text-slate-300">Bible text: {visit.bible_text}</p>}
        {visit.remarks && <p className="whitespace-pre-wrap text-sm text-slate-500 dark:text-slate-400">{visit.remarks}</p>}
      </li>)}
    </ol>
    {pagination.pages > 1 && <div className="px-5"><Pagination {...pagination} /></div>}
  </> : <p className="p-5 text-sm text-slate-500">No visit history found for this publisher.</p>;
}
