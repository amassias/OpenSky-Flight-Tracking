import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../shared/api";
import type { Flight, LiveAircraft } from "../../../shared/types";
import { matchingFlightTrack } from "../../../shared/utils";
import { useLocalTrace } from "../localTrace";

const PREVIEW_DELAY_MS = 250;

export function useFlightTrack(flight: Flight | null, selectedFix: LiveAircraft | null) {
  const icao24 = flight?.icao24;
  const callsign = flight?.callsign;
  const time = flight?.primary_time ?? flight?.first_seen ?? 0;
  const source = flight?.data_source;
  const enabled = Boolean(icao24) && source !== "scheduled";
  const track = useQuery({
    queryKey: ["track", icao24, time, callsign, source],
    queryFn: ({ signal }) => api.track(icao24!, time, signal, callsign),
    enabled,
    staleTime: 30_000,
    refetchInterval: source === "live-nearby" ? 90_000 : false,
    retry: 2,
    retryDelay: attempt => 1_000 * (attempt + 1),
    placeholderData: previous => previous?.track.icao24 && previous.track.icao24.toLowerCase() === icao24?.toLowerCase() ? previous : undefined,
  });

  const recorded = useMemo(() => matchingFlightTrack(track.data, flight), [track.data, flight]);
  const needsPreview = enabled && time === 0 && !recorded?.track.path?.length && track.isFetching;
  const selection = icao24 ? `${icao24}:${callsign ?? ""}` : null;
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  useEffect(() => {
    if (!needsPreview || selection === null) return;
    const timeout = window.setTimeout(() => setPreviewFor(selection), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [needsPreview, selection]);

  const preview = useQuery({
    queryKey: ["track-preview", icao24, callsign],
    queryFn: ({ signal }) => api.track(icao24!, 0, signal, callsign, "history"),
    enabled: needsPreview && previewFor === selection,
    staleTime: 30_000,
    retry: false,
  });
  const history = useMemo(() => time === 0 && preview.data?.track.source === "skytrace-history"
    ? matchingFlightTrack(preview.data, flight) : undefined, [flight, time, preview.data]);
  const seen = useLocalTrace(icao24, callsign, selectedFix);
  const currentTrack = recorded?.track.path?.length ? recorded
    : history?.track.path?.length ? history
    : source === "live-nearby" && seen ? seen : recorded;

  return { track, currentTrack };
}
