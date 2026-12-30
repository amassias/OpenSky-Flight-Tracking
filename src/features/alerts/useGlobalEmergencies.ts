import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../../shared/api";
import { recentSnapshot } from "../../shared/recentSnapshot";
import { useNow } from "../../shared/hooks/useNow";
import { withSnapshotEmergencies } from "./emergencySources";

/**
 * Worldwide emergency squawks, from the squawk feed and the worldwide snapshot together.
 * The snapshot is a large download: with `withSnapshot` off it is only read when already here.
 */
export function useGlobalEmergencies({ withSnapshot = true } = {}) {
  const now = useNow(10_000) / 1000;
  const alerts = useQuery({
    queryKey: ["global-emergencies"], queryFn: ({ signal }) => api.emergencies(signal),
    staleTime: 30_000, gcTime: 10 * 60_000, retry: false,
    refetchInterval: query => {
      const retry = query.state.error instanceof ApiError ? query.state.error.details?.retry_after_seconds : undefined;
      return Math.max(30, Math.min(300, typeof retry === "number" && Number.isFinite(retry) ? retry : query.state.data?.retry_after_seconds ?? 60)) * 1000;
    },
    refetchOnReconnect: true,
    refetchOnMount: "always",
  });
  // Second source: the worldwide snapshot, which lists emergencies the squawk feed can miss.
  const world = useQuery({ queryKey: ["global-emergencies-snapshot"], queryFn: ({ signal }) => recentSnapshot(signal), enabled: withSnapshot, staleTime: 60_000, gcTime: 5 * 60_000, retry: false, refetchInterval: 90_000, refetchOnMount: "always" });
  const merged = useMemo(() => withSnapshotEmergencies(alerts.data, world.data, Date.now() / 1000), [alerts.data, world.data]);
  const age = merged ? Math.max(0, now - merged.time) : 0;
  const expired = age > 300;
  const delayed = Boolean((alerts.isError && !merged) || merged?.status === "delayed" || age > 90);
  return { now, alerts, snapshot: expired ? undefined : merged, delayed, expired };
}
