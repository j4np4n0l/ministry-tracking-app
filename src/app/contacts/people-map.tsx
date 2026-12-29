"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { MapPerson, MapTerritory } from "./people-map-inner";

const PeopleMapInner = dynamic(() => import("./people-map-inner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[560px] items-center justify-center rounded-2xl bg-slate-100 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">
      Loading People map...
    </div>
  ),
});

// Keep only the latest map inputs in memory for navigation within this tab.
// Fresh server props replace the entry whenever records or boundaries change.
let lastMap: { key: string; people: MapPerson[]; territories: MapTerritory[] } | undefined;

function reuseMapInputs(people: MapPerson[], territories: MapTerritory[]) {
  if (typeof window === "undefined") return { key: "", people, territories };
  const key = JSON.stringify([people, territories]);
  if (lastMap?.key === key) return lastMap;
  lastMap = { key, people, territories };
  return lastMap;
}

export default function PeopleMap({ people, territories, focusPeople = false }: { people: MapPerson[]; territories: MapTerritory[]; focusPeople?: boolean }) {
  const cached = useMemo(() => reuseMapInputs(people, territories), [people, territories]);
  return <PeopleMapInner people={cached.people} territories={cached.territories} focusPeople={focusPeople} />;
}
