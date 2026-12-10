"use client";

import { useQuery } from "@tanstack/react-query";
import type { AlertRow } from "@/types/database";

export const ALERTS_KEY = ["alerts"] as const;

async function fetchAlerts(): Promise<AlertRow[]> {
  const res = await fetch("/api/alerts", { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load alerts");
  return res.json();
}

/** Polls every 60s (spec: alerts are a query, there is no scheduler). The sidebar badge and the alerts page share this cache entry. */
export function useAlerts(initialData?: AlertRow[]) {
  return useQuery({
    queryKey: ALERTS_KEY,
    queryFn: fetchAlerts,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    initialData,
  });
}
