"use client";

import { useEffect } from "react";
import { warmPeopleDirectory } from "@/lib/people-device-cache";

export default function WarmPeopleDirectory({ userId }: { userId: string }) {
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") void warmPeopleDirectory(userId).catch(() => {});
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [userId]);
  return null;
}
