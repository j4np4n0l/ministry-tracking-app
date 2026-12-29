"use client";

import dynamic from "next/dynamic";
import type { MapPerson, MapTerritory } from "./people-map-inner";

const PeopleMapInner = dynamic(() => import("./people-map-inner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[560px] items-center justify-center rounded-2xl bg-slate-100 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">
      Loading People map...
    </div>
  ),
});

export default function PeopleMap({ people, territories, focusPeople = false }: { people: MapPerson[]; territories: MapTerritory[]; focusPeople?: boolean }) {
  return <PeopleMapInner people={people} territories={territories} focusPeople={focusPeople} />;
}
