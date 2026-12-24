import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../shared/api";
import type { Flight, LiveAircraft, TrackResponse } from "../../../shared/types";
import { matchingFlightTrack } from "../../../shared/utils";
import { useLocalTrace } from "../localTrace";

const PREVIEW_DELAY_MS = 250;

function usableTrack(response: TrackResponse | undefined) {
  const positions = response?.track.path?.filter(point => Number.isFinite(point[1]) && Number.isFinite(point[2]));
  return positions && positions.length >= 2 ? response : undefined;
}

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

  const recorded = useMemo(() => usableTrack(matchingFlightTrack(track.data, flight)), [track.data, flight]);
  const needsPreview = enabled && time === 0 && !recorded;
  const selection = icao24 ? `${icao24}:${callsign ?? ""}` : null;
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  useEffect(() => {
    if (!needsPreview || !track.isFetching || selection === null) return;
    const timeout = window.setTimeout(() => setPreviewFor(selection), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [needsPreview, selection, track.isFetching]);

  const preview = useQuery({
    queryKey: ["track-preview", icao24, callsign],
    queryFn: ({ signal }) => api.track(icao24!, 0, signal, callsign, "history"),
    enabled: needsPreview && (!track.isFetching || previewFor === selection),
    staleTime: 30_000,
    retry: false,
  });
  const history = useMemo(() => time === 0 && preview.data?.track.source === "skytrace-history"
    ? usableTrack(matchingFlightTrack(preview.data, flight)) : undefined, [flight, time, preview.data]);
  const seen = useLocalTrace(icao24, callsign, selectedFix);
  const currentTrack = recorded ?? history ?? (source === "live-nearby" ? seen : undefined);

  // The archive may be the source that came back.
  const retryTrack = () => {
    void track.refetch();
    if (needsPreview) void preview.refetch();
  };

  return { track, currentTrack, retryTrack, trackLoading: track.isFetching || (needsPreview && preview.isFetching) };
}
