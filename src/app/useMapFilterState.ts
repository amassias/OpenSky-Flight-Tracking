import { useCallback, useEffect, useMemo, useState } from "react";
import { NO_FILTERS, type MapFilters } from "../features/map/mapFilters";
import { usePersistentState } from "../shared/hooks/usePersistentState";
import { readSharedFilters } from "./urlState";

export function useMapFilterState(initialParams: URLSearchParams) {
  const [stored, setStored] = usePersistentState<MapFilters>("skytrace-filters", NO_FILTERS);
  // Text and the group are session-only so a returning visitor sees local traffic.
  const [session, setSession] = useState<Pick<MapFilters, "query" | "group" | "airline" | "aircraftType" | "country" | "operators" | "label">>({ query: "" });
  const [sharedFilters, setSharedFilters] = useState(() => readSharedFilters(initialParams));
  useEffect(() => {
    const country = sharedFilters?.country;
    if (!country || sharedFilters.operators) return;
    void import("../features/jet/search").then(({ countryFilter }) => {
      setSharedFilters(current => current?.country === country ? { ...current, ...countryFilter(country) } : current);
    }).catch(() => setSharedFilters(current => current?.country === country ? NO_FILTERS : current));
  }, [sharedFilters]);
  const filters = useMemo(() => sharedFilters ?? {
    ...NO_FILTERS,
    ...stored,
    country: session.country, operators: session.operators, label: session.label,
    query: session.query,
    group: session.group,
    airline: session.airline,
    aircraftType: session.aircraftType,
  }, [session, sharedFilters, stored]);

  const setFilters = useCallback((next: MapFilters) => {
    if (sharedFilters) {
      setSharedFilters(next);
      return;
    }
    const { query, group, airline, aircraftType, country, operators, label, ...controls } = next;
    setStored({ ...controls, query: "" });
    setSession({ query, group, airline, aircraftType, country, operators, label });
  }, [setStored, sharedFilters]);

  return { filters, sharedFilters, setFilters };
}
