"use client";

import dynamic from "next/dynamic";

export type TerritoryPoint = [number, number];
export type TerritoryPolygon = TerritoryPoint[][];
export type TerritoryPersonPin = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
};

const TerritoryMapInner = dynamic(() => import("./territory-map-inner"), {
  ssr: false,
  loading: () => <div className="flex h-80 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500 dark:bg-slate-800">Loading map...</div>,
});

type Props = {
  points: TerritoryPoint[];
  polygons?: TerritoryPolygon[];
  people?: TerritoryPersonPin[];
  interactive?: boolean;
  height?: number;
  onPointsChange?: (points: TerritoryPoint[]) => void;
};

export default function TerritoryMap(props: Props) {
  return <TerritoryMapInner {...props} />;
}
