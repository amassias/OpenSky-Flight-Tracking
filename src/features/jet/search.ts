import { operatorCode } from "../../shared/aircraftIdentity";
import type { Flight, MapView } from "../../shared/types";
import { distanceKm } from "../../shared/utils";
import { NO_FILTERS, filterAircraft, type MapFilters } from "../map/mapFilters";
import { OPERATORS, type Criteria, type Sort } from "./criteria";

export { OPERATORS } from "./criteria";

/** The operator a flight number belongs to. Military aircraft have none. */
export function operator(flight: Flight) {
  return flight.military ? undefined : OPERATORS[operatorCode(flight)];
}

/** Maximum take-off weight in tonnes, rounded, to rank aircraft by size. Types not listed are not ranked. */
const WEIGHTS = new Map(
  `A225 640 A388 575 B748 448 B744 413 A124 405 C5M 381 B77W 352 B779 352 A346 368 B77L 347 A345 372 A35K 319 B772 298 B773 299 A359 280 C17 265 A343 276 A342 275 B78X 254 B789 254 A339 251 A338 251
MD11 286 A333 242 A332 242 B788 228 B764 204 B763 187 A306 172 A310 164 A3ST 155 B762 179 A400 141 B753 124 B752 116 A21N 97 A321 94 B39M 88 B739 85 B38M 82 A20N 79 A320 78 B738 79 B37M 80 C919 79 A19N 76 A319 76 B737 70
C130 70 C30J 79 A318 68 BCS3 71 BCS1 63 E295 62 E290 56 E195 52 E190 52 GL7T 52 G650 45 GLEX 45 GL5T 42 E75L 40 E75S 40 E170 39 CRJX 42 CRJ9 38 CRJ7 34 DH8D 30 FA8X 33 FA7X 32 CL60 22 CRJ2 24 E145 22 AT76 23 AT75 23 AT72 23 AT45 19 AT46 19 AT43 17
SF34 13 DH8A 16 DH8C 20 F2TH 19 C68A 14 CL35 18 E55P 8 C56X 9 BE20 6 B350 7 PC24 8 PC12 5 C208 4 TBM9 3 C25A 6 C25B 6 C25C 8 SR22 2 SR20 1 DA42 2 DA40 1 C172 1 C182 1 P28A 1 C152 1 C150 1`
    .split(/\s+/)
    .reduce<[string, number][]>((list, word, i, all) => (i % 2 ? [...list, [all[i - 1], Number(word)]] : list), []),
);

/** The heaviest types: enough to find the biggest aircraft in the air anywhere. */
export const HEAVIEST = [...WEIGHTS].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([type]) => type).join(",");

/** The lightest types, for the smallest aircraft in the air anywhere. */
export const LIGHTEST = [...WEIGHTS].sort((a, b) => a[1] - b[1]).slice(0, 12).map(([type]) => type).join(",");

const measures: Partial<Record<Sort, [(flight: Flight) => number | null | undefined, 1 | -1]>> = {
  largest: [(f) => WEIGHTS.get(f.aircraft_type?.toUpperCase() ?? ""), -1],
  smallest: [(f) => WEIGHTS.get(f.aircraft_type?.toUpperCase() ?? ""), 1],
  highest: [(f) => f.baro_altitude, -1],
  lowest: [(f) => (f.on_ground ? null : f.baro_altitude), 1],
  fastest: [(f) => f.velocity, -1],
  slowest: [(f) => (f.on_ground ? null : f.velocity), 1],
};

/** The part of a search the map can filter on. */
export function toFilters({ country, airline, type, military, minFt, maxFt }: Criteria): Partial<MapFilters> {
  return {
    ...(country ? countryFilter(country) : {}),
    ...(airline ? { airline } : {}),
    ...(type ? { aircraftType: type } : {}),
    ...(military ? { militaryOnly: true } : {}),
    ...(minFt != null ? { minAltitudeFt: minFt } : {}),
    ...(maxFt != null ? { maxAltitudeFt: maxFt } : {}),
  };
}
export function countryFilter(country: string) {
  const wanted = country.split(",");
  return { country, operators: Object.keys(OPERATORS).filter((code) => wanted.includes(OPERATORS[code][0])) };
}

/** Which aircraft in view match, best first. `route` holds the aircraft an airport board confirms. */
export function search(
  criteria: Criteria,
  traffic: readonly Flight[],
  active: MapFilters,
  view?: Pick<MapView, "latitude" | "longitude"> | null,
  route?: { has: (icao24: string) => boolean },
) {
  const asked = { ...NO_FILTERS, ...toFilters(criteria) };
  const ranked = criteria.sort && measures[criteria.sort];
  // The map never hides an emergency; a search only returns what was asked for.
  const matching = filterAircraft(traffic, asked, false).filter(
    (f) =>
      (!route || route.has(f.icao24)) &&
      (criteria.heading == null || (f.true_track != null && Math.abs(((f.true_track - criteria.heading + 540) % 360) - 180) <= 45)) &&
      (!criteria.moving || (!f.on_ground && f.vertical_rate != null && (criteria.moving === "climbing" ? f.vertical_rate > 1 : f.vertical_rate < -1))) &&
      (!ranked || ranked[0](f) != null),
  );
  const away = (f: Flight) =>
    view && f.latitude != null && f.longitude != null ? distanceKm([view.latitude, view.longitude], [f.latitude, f.longitude]) : Number.POSITIVE_INFINITY;
  const candidates = filterAircraft(matching, active);
  const distances = !ranked && view ? new Map(candidates.map(f => [f, away(f)])) : null;
  const visible = [...candidates].sort((a, b) =>
    ranked
      ? ranked[1] * (ranked[0](a)! - ranked[0](b)!)
      : Number(!!a.on_ground) - Number(!!b.on_ground) || Number(!a.callsign) - Number(!b.callsign) || (distances?.get(a) ?? 0) - (distances?.get(b) ?? 0),
  );
  return {
    visible,
    hidden: matching.length - visible.length,
    /** Something in view might match, but its data does not say. */
    unknown:
      (!!criteria.country && traffic.some((f) => !!f.callsign && !operator(f))) ||
      (!!criteria.type && traffic.some((f) => !f.aircraft_type && !f.aircraft_description)) ||
      (!!ranked && !matching.length && traffic.length > 0),
  };
}
