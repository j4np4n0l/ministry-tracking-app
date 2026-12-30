"use client";

import type { loadVisitDirectory } from "@/app/visits/visit-directory-action";
export type VisitDirectory = Awaited<ReturnType<typeof loadVisitDirectory>>;
export const visitSnapshots = new Map<string, { data: VisitDirectory; savedAt: number; revision: number }>();
