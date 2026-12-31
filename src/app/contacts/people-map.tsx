"use client";
import dynamic from "next/dynamic";
import type { MapFilters } from "./people-map-action";

const PeopleMapInner = dynamic(() => import("./people-map-inner"), {
  ssr: false,
  loading: () => <div className="h-[560px] rounded-2xl bg-slate-100 dark:bg-slate-800">Loading People map...</div>,
});

export default function PeopleMap({ userId, filters }: { userId: string; filters: MapFilters }) {
  return <PeopleMapInner userId={userId} filters={filters} />;
}
