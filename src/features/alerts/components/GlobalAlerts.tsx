import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { withSnapshotEmergencies } from "../emergencySources";
import { endedEntries, mergeEmergencyLog, readEmergencyLog, writeEmergencyLog, type EmergencyLogEntry } from "../emergencyLog";
import { api, ApiError } from "../../../shared/api";
import { emergencyInfo, formatTime, liveAircraftToFlight } from "../../../shared/utils";
import { useT } from "../../../shared/i18n";
import { useNow } from "../../../shared/hooks/useNow";
import type { Flight } from "../../../shared/types";

export function GlobalAlerts({ onSelect }: { onSelect: (flight: Flight) => void }) {
  const now = useNow(10_000) / 1000;
  const t = useT();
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
  const world = useQuery({ queryKey: ["global-emergencies-snapshot"], queryFn: ({ signal }) => api.globalSnapshot(signal), staleTime: 60_000, gcTime: 5 * 60_000, retry: false, refetchInterval: 90_000, refetchOnMount: "always" });
  const merged = useMemo(() => withSnapshotEmergencies(alerts.data, world.data, Date.now() / 1000), [alerts.data, world.data]);
  const age = merged ? Math.max(0, now - merged.time) : 0;
  const expired = age > 300;
  const delayed = Boolean((alerts.isError && !merged) || merged?.status === "delayed" || age > 90);
  const snapshot = !expired ? merged : undefined;
  const [log, setLog] = useState<EmergencyLogEntry[]>(readEmergencyLog);
  // Only a fresh observation counts: a delayed snapshot must not extend a signal.
  const fresh = snapshot && !delayed ? snapshot : undefined;
  useEffect(() => {
    if (!fresh) return;
    setLog((current) => {
      const next = mergeEmergencyLog(current, fresh.states, fresh.time);
      writeEmergencyLog(next);
      return next;
    });
  }, [fresh]);
  const earlier = useMemo(() => endedEntries(log, snapshot?.states ?? [], now), [log, snapshot, now]);
  return (
    <section className="global-alerts" aria-label={t("alerts.title")} aria-busy={alerts.isPending}>
      <div className="alerts-heading"><h2>{t("alerts.title")}</h2>
        <button className="text-button" type="button" disabled={alerts.isFetching} onClick={() => alerts.refetch()}>{alerts.isFetching ? t("alerts.refreshing") : t("alerts.refresh")}</button>
      </div>
      <p className="conditions-note">{t("alerts.note")}</p>
      {alerts.isPending && <div className="alerts-loading" role="status">{t("alerts.checking")}<div className="loading-placeholder" /><div className="loading-placeholder" /></div>}
      {(delayed || expired) && <div className="data-notice-inline" role="status">
        <strong>{snapshot ? t("alerts.delayed") : t("alerts.unavailable")}</strong>
        <p>{snapshot ? t("alerts.keptNote") : alerts.error instanceof ApiError ? alerts.error.message : t("alerts.feedFailed")}</p>
        <button className="text-button" type="button" disabled={alerts.isFetching} onClick={() => alerts.refetch()}>{t("alerts.retry")}</button>
      </div>}
      {snapshot && <>
        {delayed && <p className="alerts-freshness"><span className="system-dot warning" aria-hidden="true" />{t("alerts.lastObservation")}: {formatTime(snapshot.time)} UTC</p>}
        {!snapshot.states.length && <p>{delayed ? t("alerts.noneDelayed") : t("alerts.none")}</p>}
        {snapshot.states.map(aircraft => {
          const emergency = emergencyInfo(aircraft);
          return <button className="global-alert-row" type="button" key={aircraft.icao24} onClick={() => onSelect(liveAircraftToFlight(aircraft))}>
            <strong>{aircraft.callsign || aircraft.registration || aircraft.icao24.toUpperCase()}</strong>
            {aircraft.airline_name && <span className="alert-operator">{aircraft.airline_name}</span>}
            <span>{emergency?.code}: {emergency?.label}</span>
            <small>{[aircraft.registration, aircraft.aircraft_type].filter(Boolean).join(", ")}</small>
            <span className="alert-action">{t("alerts.view")}</span>
          </button>;
        })}
      </>}
      {earlier.length > 0 && <details className="alerts-log">
        <summary>{t("alerts.logTitle", { count: earlier.length })}</summary>
        <p className="conditions-note">{t("alerts.logNote")}</p>
        <ul>
          {earlier.map((entry) => <li key={`${entry.icao24}-${entry.firstSeen}`}>
            <strong>{entry.callsign || entry.icao24.toUpperCase()}</strong>
            <span>{entry.code}: {entry.label}</span>
            <small className="mono">{t("alerts.logSeen", { from: formatTime(entry.firstSeen), to: formatTime(entry.lastSeen) })}{entry.latitude != null && entry.longitude != null ? `, at ${entry.latitude.toFixed(2)}, ${entry.longitude.toFixed(2)}` : ""}</small>
          </li>)}
        </ul>
        <button className="text-button" type="button" onClick={() => { writeEmergencyLog([]); setLog([]); }}>{t("alerts.logClear")}</button>
      </details>}
      <details className="alerts-help"><summary>{t("alerts.codesHelp")}</summary><dl>
        <dt>{t("alerts.code7700")}</dt><dd>{t("alerts.code7700Body")}</dd>
        <dt>{t("alerts.code7600")}</dt><dd>{t("alerts.code7600Body")}</dd>
        <dt>{t("alerts.code7500")}</dt><dd>{t("alerts.code7500Body")}</dd>
      </dl></details>
      <a href="https://api.adsb.lol/docs" target="_blank" rel="noreferrer">{t("alerts.source")}</a>
    </section>
  );
}
