import { recentPosition } from "./evidence";
import type { Flight, MapView } from "../../shared/types";
import { NO_FILTERS, filterAircraft, type MapFilters } from "../map/mapFilters";
import type { Criteria } from "./criteria";
import { describeCriteria } from "./describe";
import type { BoardRoute, Turn } from "./history";
import { operator, search, toFilters } from "./search";
import { jetText } from "./text";

interface World {
  fr: boolean;
  traffic: readonly Flight[];
  filters: MapFilters;
  view?: Pick<MapView, "latitude" | "longitude"> | null;
  /** Aircraft an airport board confirms, for a search by destination or origin. */
  route?: { label: string; aircraft: ReadonlyMap<string, BoardRoute | undefined> };
  /** `traffic` is every aircraft in the world, not the view. */
  world?: boolean;
  /** That world is known to be incomplete: its feed was late, cut or only read in part. */
  partial?: boolean;
  /** When that world was read, if that was a while ago. */
  asOf?: number;
  /** Results already shown, when the visitor asks for another one. */
  seen?: readonly Turn[];
}
type Answer = Pick<Turn, "answer" | "notice" | "hidden" | "result" | "count" | "others">;

const key = (criteria: Criteria) => JSON.stringify(Object.entries(criteria).filter(([name]) => name !== "mode").sort(([a], [b]) => a.localeCompare(b)));

/** Finds one aircraft and says how it was chosen. */
export function findOne(criteria: Criteria, world: World): Answer {
  const found = choose(criteria, world);
  if (!world.world || (world.seen && found.result)) return found;
  // A match whose position is too old was left out of the count.
  const missing = world.partial || search(criteria, world.traffic.filter((f) => !f.on_ground && !recentPosition(f, world.asOf)), NO_FILTERS, null, world.route?.aircraft).visible.length > 0;
  return missing ? { ...found, answer: `${found.answer} ${jetText(world.fr)("partialWorld")}` } : found;
}

function choose(criteria: Criteria, { fr, traffic: all, filters, view, route, world, asOf, seen }: World): Answer {
  const t = jetText(fr);
  // Answers about the world speak of aircraft in the air.
  const traffic = world ? all.filter((f) => !f.on_ground) : all;
  const eligible = traffic.filter((f) => recentPosition(f, asOf));
  if (traffic.length && !eligible.length) {
    return { answer: fr ? "Je n’ai aucune position récente vérifiable pour cette recherche." : "I have no recent verified positions for this search.", notice: true };
  }
  const { visible, hidden, unknown } = search(criteria, eligible, filters, view, route?.aircraft);
  const n = visible.length;
  if (!n) {
    if (hidden) return { answer: t(hidden === 1 ? "hiddenOne" : "hidden", { n: hidden }), hidden, notice: true };
    if (route) return { answer: t(criteria.to ? "airTo" : "airFrom", { place: route.label }), notice: true };
    return { answer: t(world ? "noneWorld" : unknown ? "unknown" : "noneSeen"), notice: true };
  }
  const shown = new Set((seen ?? []).filter((turn) => turn.criteria && key(turn.criteria) === key(criteria)).map((turn) => turn.result?.icao24));
  const flight = visible.find((item) => !shown.has(item.icao24));
  if (!flight) return { answer: t(n === 1 ? "onlyOne" : "exhausted", { n }), notice: true };
  const how = criteria.sort ? t(`sort.${criteria.sort}`) : view ? t("nearest") : "";
  const place = route ? t(criteria.to ? "bound" : "coming", { place: route.label }) : "";
  const answer = seen
    ? t("nextOne")
    : criteria.sort
      ? t(n === 1 ? "rankedOne" : world ? "rankedWorld" : "ranked", { n, place, how })
      : t(n === 1 ? (world ? "foundOneWorld" : "foundOne") : world ? "foundWorld" : "found", { n, place }) + (n > 1 && how ? " " + t("here", { how }) : "");
  const card = (item: Flight) => ({
    icao24: item.icao24,
    callsign: item.callsign || item.registration || item.icao24.toUpperCase(),
    label: item.airline_name || operator(item)?.[1] || "",
    details: item.aircraft_type ?? "",
    route: route?.aircraft.get(item.icao24),
  });
  const others = visible.filter((item) => item !== flight && !shown.has(item.icao24)).slice(0, 3).map(card);
  return {
    // The best of what the filters leave is not the best there is.
    answer: hidden && !seen ? `${answer} ${t("alsoHidden", { n: hidden })}` : answer,
    hidden: hidden || undefined,
    count: n,
    result: card(flight),
    ...(others.length ? { others } : {}),
  };
}

/** The filters a search puts on the map, or why it would leave it empty. */
export function filterMap(criteria: Criteria, { fr, traffic, filters }: World): Answer & { filters?: MapFilters } {
  const t = jetText(fr);
  const { country, airline, type, military } = criteria;
  // An altitude narrows what is on the map; anything else is a new search and replaces it.
  const narrows = !country && !airline && !type && !military;
  const label = describeCriteria(criteria, fr);
  const next = { ...(narrows ? filters : NO_FILTERS), ...toFilters(criteria), label };
  const n = filterAircraft(traffic, next).length;
  if (!n) return { answer: t("none"), notice: true };
  return { answer: t(n === 1 ? "filteredOne" : "filtered", { n, label: label.replace(/^(?:Compagnies|Avions)/, (word) => word.toLowerCase()) }), filters: next, count: n };
}
