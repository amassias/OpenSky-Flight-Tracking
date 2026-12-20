import { useCallback, useMemo, useState } from "react";
import { NO_FILTERS, type MapFilters } from "../features/map/mapFilters";
import { usePersistentState } from "../shared/hooks/usePersistentState";
import { readSharedFilters } from "./urlState";

export function useMapFilterState(initialParams: URLSearchParams) {
  const [stored, setStored] = usePersistentState<MapFilters>("skytrace-filters", NO_FILTERS);
  // Text and the group are session-only so a returning visitor sees local traffic.
  const [session, setSession] = useState<Pick<MapFilters, "query" | "group" | "airline" | "aircraftType">>({ query: "" });
  const [sharedFilters, setSharedFilters] = useState(() => readSharedFilters(initialParams));
  const filters = useMemo(() => sharedFilters ?? {
    ...NO_FILTERS,
    ...stored,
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
    const { query, group, airline, aircraftType, ...controls } = next;
    setStored({ ...controls, query: "" });
    setSession({ query, group, airline, aircraftType });
  }, [setStored, sharedFilters]);

  return { filters, sharedFilters, setFilters };
}
