import type { LiveAircraft } from "./types";

/** Vehicles, towers and test transmitters use these where an aircraft has its type or its tail. */
const NOT_AIRCRAFT = /^(?:GND|GRND|SERV|EMER|TWR)$/i;

/**
 * What a transponder sends, made fit to show. An unset callsign arrives as "@@@@@@@@" or dots,
 * and airport vehicles arrive among the aircraft.
 */
export function cleanStates<T extends Pick<LiveAircraft, "callsign" | "registration" | "aircraft_type">>(states: readonly T[]): T[] {
  return states.flatMap((state) => {
    if (NOT_AIRCRAFT.test(state.aircraft_type ?? "") || NOT_AIRCRAFT.test(state.registration ?? "")) return [];
    const callsign = state.callsign && (/[A-Z0-9]/i.test(state.callsign) && !/^UNIDENT/i.test(state.callsign) ? state.callsign.replace(/[^A-Z0-9-]/gi, "") : "");
    return [callsign === state.callsign ? state : { ...state, callsign }];
  });
}
