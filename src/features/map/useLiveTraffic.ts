import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { api, ApiError } from "../../shared/api";
import { rememberSnapshot } from "../../shared/recentSnapshot";
import type { Bounds, LiveAircraft, LiveFlightsResponse } from "../../shared/types";
import { splitBoundsIntoTiles, viewportTileCount } from "../../shared/utils";
import { LOCAL_CELLS, takeOpeningTraffic } from "./openingTraffic";
import { newestFix, preserveAirframeAppearance, isAircraftInBounds, LIVE_AIRCRAFT_CACHE_TTL_MS, pruneExpiredViewportCache, viewportCacheKey, writeViewportCache, type ViewportCacheEntry } from "../flights/liveCache";
import { causeFromError, causeFromReason, type LiveCause, type ReducedCoverage } from "./liveStatus";

const REDUCED_COVERAGE_CELLS = 4;
const LOCAL_FEED_REFRESH_SECONDS = 8;
const DELAYED_SNAPSHOT_SECONDS = 180;

function isDelayed({ time }: LiveFlightsResponse): boolean {
  return time != null && Date.now() / 1000 - time > DELAYED_SNAPSHOT_SECONDS;
}

function currentCell(response: LiveFlightsResponse): boolean {
  return !response.degraded && response.coverage_complete !== false && !isDelayed(response);
}

async function loadLocalCell(cell: Bounds, signal: AbortSignal, canUseOpenSky: boolean): Promise<LiveFlightsResponse> {
  let publicAnswer: LiveFlightsResponse | undefined;
  try {
    publicAnswer = await api.liveFlights(cell, signal, true);
    if (currentCell(publicAnswer) || !canUseOpenSky) return publicAnswer;
  } catch (error) {
    if (signal.aborted || !canUseOpenSky) throw error;
  }
  try {
    signal.throwIfAborted();
    const alternate = await api.liveFlights(cell, signal, false);
    if (!publicAnswer || currentCell(alternate)) return alternate;
    return (alternate.time ?? 0) > (publicAnswer.time ?? 0) ? alternate : publicAnswer;
  } catch (error) {
    if (signal.aborted || !publicAnswer) throw error;
    return publicAnswer;
  }
}

interface ProgressiveLiveState {
  data: LiveFlightsResponse | null;
  fetching: boolean;
  loadedTiles: number;
  totalTiles: number;
  failedTiles: number;
  error: string | null;
  /** Why the live feed is degraded, or null while it is healthy. */
  cause?: LiveCause | null;
  reducedCoverage?: ReducedCoverage;
}

/** The last Global snapshot: never erased, replaced only by a newer one. */
interface KeptSnapshot {
  states: LiveAircraft[];
  observation: LastAnswer;
}

/** When the positions on the map were taken (unix seconds, null when unknown) and when the last answer reached the browser. */
interface LastAnswer {
  time: number | null;
  receivedAt: number;
}

interface LiveTrafficOptions {
  bounds: Bounds | null;
  visibleBoundsRef: RefObject<Bounds | null>;
  liveAvailable: boolean;
  liveEnabled: boolean;
  liveProbePending: boolean;
}

export function useLiveTraffic({ bounds, visibleBoundsRef, liveAvailable, liveEnabled, liveProbePending }: LiveTrafficOptions) {
  const aircraftCacheRef = useRef(new Map<string, LiveAircraft>());
  const aircraftCacheSeenAtRef = useRef(new Map<string, number>());
  const viewportCacheRef = useRef(new Map<string, ViewportCacheEntry>());
  const [liveRefresh, setLiveRefresh] = useState(0);
  // A hidden tab skips its refresh rounds: nobody sees them and each one
  // spends provider quota. The skipped round runs as soon as the tab returns.
  const refreshSkippedRef = useRef(false);
  const requestLiveRefresh = useCallback(() => {
    if (document.hidden) refreshSkippedRef.current = true;
    else setLiveRefresh((value) => value + 1);
  }, []);
  useEffect(() => {
    function resume() {
      if (document.hidden || !refreshSkippedRef.current) return;
      refreshSkippedRef.current = false;
      setLiveRefresh((value) => value + 1);
    }
    document.addEventListener("visibilitychange", resume);
    // Back online: refresh now rather than waiting out the retry timer.
    window.addEventListener("online", requestLiveRefresh);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", requestLiveRefresh);
    };
  }, [requestLiveRefresh]);
  const [liveState, setLiveState] = useState<ProgressiveLiveState>({
    data: null,
    fetching: false,
    loadedTiles: 0,
    totalTiles: 0,
    failedTiles: 0,
    error: null,
  });
  // The last complete private request: while it is fresh, panning inside it
  // needs no network at all.
  const coverageRef = useRef<{ bounds: Bounds; until: number } | null>(null);
  const handledRefreshRef = useRef(0);
  const globalCacheRef = useRef<{ response: LiveFlightsResponse; until: number } | null>(null);
  const globalRequestRef = useRef<Promise<LiveFlightsResponse> | null>(null);
  const keptSnapshotRef = useRef<KeptSnapshot | null>(null);
  const degradationRef = useRef<{ cause: LiveCause | null; reducedCoverage: ReducedCoverage }>({ cause: null, reducedCoverage: null });
  useEffect(() => {
    if (!bounds || !liveAvailable || !liveEnabled) return;
    const controller = new AbortController();
    // A close-up view fits one or two cells of the public ADS-B feed, which
    // answers in a fraction of a second (the Local feed). Anything wider is
    // covered by the shared Global snapshot, one request for the whole world
    // (ADR 0008): no tiling, no per-cell cadence.
    const wideView = viewportTileCount(bounds) > LOCAL_CELLS;
    if (wideView) coverageRef.current = null;
    const tiles = wideView ? [bounds] : splitBoundsIntoTiles(bounds);
    const totalViewportTiles = tiles.length;
    const forcedRefresh = handledRefreshRef.current !== liveRefresh;
    handledRefreshRef.current = liveRefresh;
    const viewportKey = viewportCacheKey(bounds);
    const now = Date.now();
    const staleBefore = now - LIVE_AIRCRAFT_CACHE_TTL_MS;
    for (const [icao24, seenAt] of aircraftCacheSeenAtRef.current) {
      if (seenAt < staleBefore) {
        aircraftCacheSeenAtRef.current.delete(icao24);
        aircraftCacheRef.current.delete(icao24);
      }
    }
    // Expire both the identifier cache and the per-viewport snapshots from
    // the same clock. A failed refresh may keep a snapshot visible, but it
    // must not extend its freshness window indefinitely.
    pruneExpiredViewportCache(viewportCacheRef.current, staleBefore);
    const cachedViewport = viewportCacheRef.current.get(viewportKey);
    const retained = new Map<string, LiveAircraft>();
    // Restore a previously visited viewport before making a network request.
    // It is deliberately short-lived: the response below remains authoritative
    // and replaces stale rows as soon as the provider answers.
    for (const aircraft of cachedViewport?.states ?? []) {
      if (!isAircraftInBounds(aircraft, bounds)) continue;
      const latest = newestFix(aircraftCacheRef.current.get(aircraft.icao24), aircraft);
      aircraftCacheRef.current.set(aircraft.icao24, latest);
      if (!aircraftCacheSeenAtRef.current.has(aircraft.icao24)) {
        aircraftCacheSeenAtRef.current.set(aircraft.icao24, cachedViewport?.cachedAt ?? now);
      }
    }
    for (const aircraft of aircraftCacheRef.current.values()) {
      if (isAircraftInBounds(aircraft, bounds)) retained.set(aircraft.icao24, aircraft);
    }
    const kept = keptSnapshotRef.current;
    const worldFallback = new Map<string, LiveAircraft>();
    // A local receiver may not see an aircraft that was in the Global snapshot.
    // Keep an already-loaded world fix in view without restarting its clock.
    if (wideView || (kept && kept.observation.receivedAt >= staleBefore)) {
      for (const aircraft of kept?.states ?? []) {
        if (!isAircraftInBounds(aircraft, bounds)) continue;
        if (wideView) {
          if (!retained.has(aircraft.icao24)) retained.set(aircraft.icao24, aircraft);
        } else {
          worldFallback.set(aircraft.icao24, aircraft);
        }
      }
    }
    const displayedStates = () => {
      if (!worldFallback.size) return Array.from(retained.values());
      const displayed = new Map(retained);
      for (const [icao24, worldFix] of worldFallback) {
        const lastFix = aircraftCacheRef.current.get(icao24) ?? worldFix;
        const latest = newestFix(worldFix, lastFix);
        if (isAircraftInBounds(latest, bounds)) displayed.set(icao24, latest);
        else displayed.delete(icao24);
      }
      return Array.from(displayed.values());
    };
    // A refresh timer or retry always goes to the network; a pan inside an
    // area that was loaded moments ago just shows what is already known.
    const visible = visibleBoundsRef.current;
    const coverage = coverageRef.current;
    if (!wideView && !forcedRefresh && !degradationRef.current.cause && visible && coverage && Date.now() < coverage.until
      && visible.lamin >= coverage.bounds.lamin && visible.lamax <= coverage.bounds.lamax
      && visible.lomin >= coverage.bounds.lomin && visible.lomax <= coverage.bounds.lomax) {
      const states = displayedStates();
      const covered: LiveFlightsResponse = {
        success: true,
        time: cachedViewport?.time ?? null,
        time_iso: null,
        count: states.length,
        states,
        provider: cachedViewport?.provider,
        coverage_tiles: 1,
        coverage_complete: true,
      };
      setLiveState({ data: covered, fetching: false, loadedTiles: 1, totalTiles: 1, failedTiles: 0, error: null, cause: null, reducedCoverage: null });

      const wait = Math.max(1_000, coverage.until - Date.now());
      const timer = setTimeout(requestLiveRefresh, wait);
      return () => clearTimeout(timer);
    }
    const freshAircraft = new Set<string>();
    const coveredTiles: Bounds[] = [];
    let loadedTiles = 0;
    let failedTiles = 0;
    let degradedTiles = 0;
    let latestTime: number | null = cachedViewport?.time ?? null;
    let provider: string | undefined = cachedViewport?.provider;
    let cacheTimestamp: number | null = cachedViewport?.cachedAt ?? null;
    // The Global snapshot says how soon it can be refreshed; the Local feed
    // refreshes every 5 to 10 s.
    const minRefreshSeconds = wideView ? 20 : 5;
    let refreshAfterSeconds = minRefreshSeconds;
    // Carried over until this round says otherwise, so the status does not flicker.
    let cause: LiveCause | null = degradationRef.current.cause;
    const previousCoverage = degradationRef.current.reducedCoverage;
    let reducedCoverage = previousCoverage === (wideView ? "wide" : "local") ? previousCoverage : null;
    let globalRefreshAt: number | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;

    const snapshot = (): LiveFlightsResponse => {
      const states = displayedStates();
      return {
        success: true,
        time: latestTime,
        time_iso: latestTime ? new Date(latestTime * 1000).toISOString() : null,
        count: states.length,
        states,
        provider,
        refresh_after_seconds: refreshAfterSeconds,
        coverage_tiles: loadedTiles,
        coverage_complete: loadedTiles >= totalViewportTiles && !cause,
        degraded: Boolean(cause),
        notice: failedTiles > 0 ? "Some live sectors are delayed. Loaded sectors remain visible." : undefined,
      };
    };

    const mergeAircraft = (states: readonly LiveAircraft[], viewport?: Bounds) => {
      const seenAt = Date.now();
      for (const incoming of states) {
        if (!incoming.icao24) continue;
        const displayed = retained.get(incoming.icao24);
        const incomingInView = !viewport || isAircraftInBounds(incoming, viewport);
        if (!incomingInView && !displayed) continue;
        const cached = aircraftCacheRef.current.get(incoming.icao24);
        const known = displayed ? newestFix(displayed, cached ?? displayed) : cached;
        const aircraft = newestFix(known, preserveAirframeAppearance(incoming, known));
        aircraftCacheRef.current.set(aircraft.icao24, aircraft);
        aircraftCacheSeenAtRef.current.set(aircraft.icao24, seenAt);
        if (viewport && (aircraft === known ? !isAircraftInBounds(aircraft, viewport) : !incomingInView)) {
          retained.delete(aircraft.icao24);
        } else {
          retained.set(aircraft.icao24, aircraft);
          freshAircraft.add(aircraft.icao24);
        }
      }
    };
    const saveViewportCache = () => {
      if (cacheTimestamp == null) return;
      writeViewportCache(viewportCacheRef.current, viewportKey, {
        states: Array.from(retained.values()),
        cachedAt: cacheTimestamp,
        time: latestTime,
        provider,
      });
    };

    setLiveState({
      data: retained.size || worldFallback.size ? snapshot() : null,
      fetching: true,
      loadedTiles: 0,
      totalTiles: totalViewportTiles,
      failedTiles: 0,
      error: null,
      cause,
      reducedCoverage,
    });

    const loadTile = async (tile: Bounds) => {
      try {
        const localCell = (cell: Bounds) => loadLocalCell(cell, controller.signal, !liveProbePending);
        let response: LiveFlightsResponse;
        let globalResponse = false;
        let covered: Bounds[] = [tile];
        if (wideView) {
          try {
            const cached = globalCacheRef.current;
            if (!forcedRefresh && cached && Date.now() < cached.until) {
              response = cached.response;
              globalRefreshAt = cached.until;
            } else {
              globalCacheRef.current = null;
              // The world request belongs to the map, so a pan can join it.
              globalRequestRef.current ??= (takeOpeningTraffic() ?? api.globalSnapshot()).finally(() => { globalRequestRef.current = null; });
              response = await globalRequestRef.current;
            }
            if (controller.signal.aborted) return;
            rememberSnapshot(response);
            // A degraded answer is the last snapshot, labelled with its real age.
            cause = response.degraded ? causeFromReason(response.degraded_reason) : null;
            reducedCoverage = null;
            if (response.degraded) covered = [];
            const kept = keptSnapshotRef.current;
            const keptTime = kept?.observation.time;
            if (keptTime != null && (response.time == null || response.time < keptTime)) {
              throw new ApiError("Global snapshot is older than the last observation", 503);
            }
            if (globalRefreshAt == null && !response.degraded && !isDelayed(response)) {
              const interval = Math.max(minRefreshSeconds, response.refresh_after_seconds ?? minRefreshSeconds);
              const freshUntil = response.time == null ? Infinity : (response.time + DELAYED_SNAPSHOT_SECONDS) * 1_000;
              globalRefreshAt = Math.min(Date.now() + interval * 1_000, freshUntil);
              globalCacheRef.current = { response, until: globalRefreshAt };
            }
            if (response !== cached?.response) {
              keptSnapshotRef.current = {
                states: response.states,
                observation: { time: response.time, receivedAt: Date.now() },
              };
            }
            // A successful download may contain an old published snapshot.
            // Keep it as context, but fetch recent positions around the centre.
            if (isDelayed(response)) {
              for (const aircraft of response.states) {
                if (isAircraftInBounds(aircraft, bounds)) retained.set(aircraft.icao24, newestFix(retained.get(aircraft.icao24), aircraft));
              }
              latestTime = response.time;
              throw new ApiError("Global snapshot is delayed", response.degraded_reason === "quota" ? 429 : 503);
            }
            globalResponse = true;
          } catch (error) {
            if (controller.signal.aborted) throw error;
            // No snapshot: fall back to a few Local feed cells around the centre.
            cause = causeFromError(error);
            const cells = splitBoundsIntoTiles(tile, REDUCED_COVERAGE_CELLS);
            const answers = await Promise.allSettled(cells.map(localCell));
            const answered = answers.flatMap((answer, index) => answer.status === "fulfilled" ? [{ cell: cells[index], response: answer.value }] : []);
            if (!answered.length) throw error;
            // Stale data is useful as context, but only a current cell can
            // establish that an aircraft missing from its answer has left.
            const current = answered.filter(item => currentCell(item.response));
            covered = current.map(item => item.cell);
            reducedCoverage = covered.length ? "wide" : null;
            const latest = (current.length ? current : answered).reduce((best, item) =>
              (item.response.time ?? 0) > (best.response.time ?? 0) ? item : best,
            );
            response = { ...latest.response, states: answered.flatMap(item => item.response.states) };
          }
        } else {
          response = await localCell(tile);
          if (!currentCell(response)) {
            covered = [];
            degradedTiles += 1;
            cause = causeFromReason(response.degraded_reason);
          }
        }
        if (controller.signal.aborted) return;
        // A cached world remains available for the next pan. Only merge its current viewport.
        mergeAircraft(response.states, globalResponse ? tile : undefined);
        loadedTiles += 1;
        coveredTiles.push(...covered);
        latestTime = Math.max(latestTime ?? 0, response.time ?? 0) || latestTime;
        provider = response.provider || provider;
        if (wideView || covered.length) {
          const defaultInterval = wideView ? minRefreshSeconds : LOCAL_FEED_REFRESH_SECONDS;
          refreshAfterSeconds = Math.max(refreshAfterSeconds, response.refresh_after_seconds ?? defaultInterval);
        }
        if (!wideView && cause && coveredTiles.length) reducedCoverage = "local";
        cacheTimestamp = Date.now();
        const data = snapshot();
        saveViewportCache();
        setLiveState({ data, fetching: true, loadedTiles, totalTiles: totalViewportTiles, failedTiles, error: null, cause, reducedCoverage });

      } catch (error) {
        if (controller.signal.aborted) return;
        failedTiles += 1;
        cause = wideView ? cause ?? causeFromError(error) : causeFromError(error);
        if (!wideView && coveredTiles.length) reducedCoverage = "local";
        setLiveState({
          data: retained.size || worldFallback.size ? snapshot() : null,
          fetching: true,
          loadedTiles,
          totalTiles: totalViewportTiles,
          failedTiles,
          error: error instanceof Error ? error.message : "Live sector unavailable",
          cause,
          reducedCoverage,
        });
      }
    };

    void Promise.all(tiles.map(loadTile)).then(() => {
      if (controller.signal.aborted) return;
      // Retire missing rows from covered tiles. The separate world fallback
      // can still show their last observation until it expires.
      for (const [icao24, aircraft] of retained) {
        if (freshAircraft.has(icao24)) continue;
        if (aircraft.latitude == null || aircraft.longitude == null) continue;
        const insideCoveredTile = coveredTiles.some((tile) => isAircraftInBounds(aircraft, tile));
        if (insideCoveredTile) {
          retained.delete(icao24);
          if (!worldFallback.has(icao24)) {
            aircraftCacheRef.current.delete(icao24);
            aircraftCacheSeenAtRef.current.delete(icao24);
          }
        }
      }
      saveViewportCache();
      if (!wideView) {
        if (failedTiles === 0 && degradedTiles === 0) cause = null;
        reducedCoverage = cause && coveredTiles.length ? "local" : null;
      }
      degradationRef.current = { cause, reducedCoverage };
      if (!wideView && failedTiles === 0 && loadedTiles > 0 && !cause) {
        coverageRef.current = { bounds, until: Date.now() + Math.max(minRefreshSeconds, refreshAfterSeconds) * 1_000 };
      }
      const data = retained.size || worldFallback.size || loadedTiles ? snapshot() : null;
      setLiveState({
        data,
        fetching: false,
        loadedTiles,
        totalTiles: totalViewportTiles,
        failedTiles,
        error: failedTiles && !retained.size ? "Live traffic is temporarily unavailable." : null,
        cause,
        reducedCoverage,
      });
      // A failed or empty round is retried quickly instead of waiting a full
      // refresh interval with a blank or stale map.
      const retrySoon = failedTiles > 0 || (!wideView && retained.size === 0);
      // While degraded, retry gently: the server already holds the last snapshot.
      const wait = reducedCoverage === "local" ? Math.max(1_000, refreshAfterSeconds * 1_000 - (Date.now() - now))
        : retrySoon ? (cause ? 30_000 : 5_000) : Math.max(cause ? 30 : minRefreshSeconds, refreshAfterSeconds) * 1_000;
      refreshTimer = setTimeout(requestLiveRefresh, globalRefreshAt == null ? wait : Math.min(wait, Math.max(1_000, globalRefreshAt - Date.now())));
    });

    return () => {
      controller.abort();
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [bounds, liveAvailable, liveEnabled, liveProbePending, liveRefresh, requestLiveRefresh, visibleBoundsRef]);

  return { liveState, requestLiveRefresh };
}
