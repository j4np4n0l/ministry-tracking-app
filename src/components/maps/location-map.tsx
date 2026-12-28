"use client";

import dynamic from "next/dynamic";

const LocationMapInner = dynamic(() => import("./location-map-inner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-80 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">
      Loading map...
    </div>
  ),
});

type Coordinates = {
  latitude: number;
  longitude: number;
};

type Props = {
  latitude: number | null;
  longitude: number | null;
  onChange?: (coordinates: Coordinates) => void;
  interactive?: boolean;
  height?: number;
  autoLocate?: boolean;
  accuracy?: number | null;
  onAccuracyChange?: (accuracy: number | null) => void;
  onLocationError?: (message: string) => void;
};

export default function LocationMap(props: Props) {
  return <LocationMapInner {...props} />;
}
