"use client";

import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { fetchVisitPage } from "./visit-page-action";
import { VISITS_PER_PAGE } from "@/lib/visit-pagination";

export function useVisitPages<T extends { id: string }>(total: number, setVisits: Dispatch<SetStateAction<T[]>>) {
  const [loadingPages, setLoadingPages] = useState(false);
  const [pageError, setPageError] = useState("");
  const nextPage = useRef(1);
  const loadingRequest = useRef<Promise<void> | null>(null);

  const ensurePages = useCallback(async (target: number) => {
    while (nextPage.current * VISITS_PER_PAGE < total && nextPage.current < target) {
      if (loadingRequest.current) {
        try { await loadingRequest.current; } catch { return false; }
        continue;
      }
      setLoadingPages(true);
      setPageError("");
      const request = (async () => {
        const rows = await fetchVisitPage(nextPage.current);
        nextPage.current += 1;
        setVisits((current) => {
          const ids = new Set(current.map((visit) => visit.id));
          return [...current, ...rows.filter((visit) => !ids.has(visit.id))] as T[];
        });
        if (rows.length < VISITS_PER_PAGE) nextPage.current = Math.ceil(total / VISITS_PER_PAGE);
      })();
      loadingRequest.current = request;
      try {
        await request;
      } catch {
        setPageError("Could not load more visits. Please try again.");
        return false;
      } finally {
        loadingRequest.current = null;
        setLoadingPages(false);
      }
    }
    return nextPage.current >= target || target === Infinity;
  }, [total, setVisits]);

  return { ensurePages, loadingPages, pageError };
}
