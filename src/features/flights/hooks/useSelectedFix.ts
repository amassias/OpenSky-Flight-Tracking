import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../shared/api";
import type { Flight, LiveAircraft } from "../../../shared/types";
import { sameLiveFlight } from "../flightTelemetry";

const REFRESH_MS = 5_000;
/** Half a side of the box asked around the aircraft, in degrees. */
const REACH = 0.5;

/**
 * The newest position of the selected aircraft, asked at the click and then every few seconds,
 * whether or not the map still shows the area it is in. `profile` places an aircraft that was opened
 * without a position, by its registration or from the bookmarks.
 */
export function useSelectedFix(selected: Flight | null, enabled: boolean, profile?: Partial<Pick<LiveAircraft, "icao24" | "latitude" | "longitude">>): LiveAircraft | null {
  const [last, setLast] = useState<LiveAircraft | null>(null);
  const known = last && selected && sameLiveFlight(selected, last) ? last : null;
  const placed = [known, selected, profile?.icao24 === selected?.icao24 ? profile : null].find(source => source?.latitude != null && source.longitude != null);
  const { latitude, longitude } = placed ?? {};
  const current = Boolean(selected && selected.data_source !== "scheduled" && selected.data_source !== "opensky"
    && (selected.data_source === "live-nearby" || selected.primary_time === 0));
  useQuery({
    queryKey: ["selected-fix", selected?.icao24, selected?.callsign],
    enabled: enabled && current && latitude != null && longitude != null,
    queryFn: async ({ signal }) => {
      const response = await api.liveFlights({
        lamin: Math.max(-90, latitude! - REACH), lamax: Math.min(90, latitude! + REACH),
        lomin: Math.max(-180, longitude! - REACH), lomax: Math.min(180, longitude! + REACH),
      }, signal, true);
      const found = response.states.find(aircraft => sameLiveFlight(selected!, aircraft)) ?? null;
      // Missing or cached answers must not move this flight back to an older fix.
      if (found && !signal.aborted) {
        setLast(previous => previous && sameLiveFlight(selected!, previous) ? newerFix(previous, found) : found);
      }
      return found;
    },
    refetchInterval: REFRESH_MS,
    refetchOnMount: "always",
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return known;
}

/** The more recent of the two observations of one aircraft. */
export function newerFix(a: LiveAircraft | null, b: LiveAircraft | null): LiveAircraft | null {
  if (!a || !b) return a ?? b;
  return (b.time_position ?? 0) > (a.time_position ?? 0) ? b : a;
}
