import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { airportConditionsQuery } from "../airports/airportQueries";
import { currentEmergencies } from "../alerts/emergencySources";
import { useEmergencyAge } from "../alerts/useEmergencyAge";
import { useGlobalEmergencies } from "../alerts/useGlobalEmergencies";
import { watchStatuses, type WatchEntry } from "../alerts/watchlist";
import { LiveValue } from "../../shared/components/LiveValue";
import { ChevronDown } from "../../shared/components/icons";
import { useT, type TranslationKey } from "../../shared/i18n";
import { LEAVE, PANEL_SPRING } from "../../shared/springs";
import type { Airport, Flight, LiveAircraft } from "../../shared/types";
import { speedText, useUnits } from "../../shared/units";
import { emergencyInfo, formatAltitude, liveAircraftToFlight } from "../../shared/utils";
import { trafficRecords } from "./trafficRecords";
import { WIDGET_TITLES, type WidgetId } from "./widgetCatalogue";

const AIRPORT_ROWS = 3;
const ALERT_ROWS = 4;
const BOOKMARK_ROWS = 5;

export interface WidgetsProps {
  shown: readonly WidgetId[];
  /** The aircraft on the map that the filters keep. */
  aircraft: readonly LiveAircraft[];
  /** Every aircraft on the map: filters never hide an emergency. */
  traffic: readonly LiveAircraft[];
  watchlist: readonly WatchEntry[];
  /** Favourite airports, or the home airport when there is none. */
  airports: readonly Airport[];
  onSelectFlight: (flight: Flight) => void;
  onSelectAirport: (airport: Airport) => void;
  onOpenWatched: (entry: WatchEntry, live: LiveAircraft | null) => void;
  onShowAlerts: () => void;
}

const nameOf = (aircraft: Flight) => aircraft.callsign || aircraft.registration || aircraft.icao24.toUpperCase();

function Row({ title, detail, value, tone, onClick }: { title: string; detail?: ReactNode; value?: ReactNode; tone?: "danger"; onClick: () => void }) {
  return (
    <button type="button" className={`widget-row ${tone ?? ""}`} onClick={onClick}>
      <span><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
      {value && <b>{typeof value === "string" ? <LiveValue text={value} /> : value}</b>}
    </button>
  );
}

function TrafficWidget({ aircraft, onSelectFlight }: Pick<WidgetsProps, "aircraft" | "onSelectFlight">) {
  const t = useT();
  const { airborne, ground, highest, fastest } = useMemo(() => trafficRecords(aircraft), [aircraft]);
  return (
    <>
      <div className="widget-figures">
        <div><strong><LiveValue text={String(airborne)} value={airborne} /></strong><span>{t("widgets.airborne")}</span></div>
        <div><strong><LiveValue text={String(ground)} value={ground} /></strong><span>{t("widgets.ground")}</span></div>
      </div>
      {highest && <Row title={nameOf(highest)} detail={t("widgets.highest")} value={formatAltitude(highest.baro_altitude ?? highest.geo_altitude)} onClick={() => onSelectFlight(liveAircraftToFlight(highest))} />}
      {fastest?.velocity != null && <Row title={nameOf(fastest)} detail={t("widgets.fastest")} value={speedText(fastest.velocity)} onClick={() => onSelectFlight(liveAircraftToFlight(fastest))} />}
    </>
  );
}

function AlertsWidget({ traffic, onSelectFlight, onShowAlerts }: Pick<WidgetsProps, "traffic" | "onSelectFlight" | "onShowAlerts">) {
  const t = useT();
  const ageOf = useEmergencyAge();
  const { alerts, snapshot, delayed } = useGlobalEmergencies({ withSnapshot: false });
  // The banners on the map and this list must agree, whatever the squawk feed missed.
  const states = useMemo(() => currentEmergencies(snapshot?.states ?? [], traffic), [snapshot, traffic]);
  if (!snapshot && !states.length) return <p>{t(alerts.isPending ? "alerts.checking" : "alerts.unavailable")}</p>;
  return (
    <>
      {delayed && <p>{t("alerts.delayed")}</p>}
      {!states.length && <p>{t(delayed ? "alerts.noneDelayed" : "alerts.none")}</p>}
      {states.slice(0, ALERT_ROWS).map((aircraft) => {
        const info = emergencyInfo(aircraft);
        return <Row key={aircraft.icao24} tone="danger" title={nameOf(aircraft)} detail={[info?.label, ageOf(aircraft)].filter(Boolean).join(", ")} value={info?.code} onClick={() => onSelectFlight(liveAircraftToFlight(aircraft))} />;
      })}
      {states.length > ALERT_ROWS && <button type="button" className="popover-reset" onClick={onShowAlerts}>{t("widgets.allAlerts", { count: states.length })}</button>}
    </>
  );
}

function AirportRow({ airport, onSelect }: { airport: Airport; onSelect: () => void }) {
  const t = useT();
  const conditions = useQuery(airportConditionsQuery(airport.icao));
  const weather = conditions.data?.weather;
  const category = weather?.flight_category;
  const wind = weather?.wind_kt == null ? null : weather.wind_kt === 0 ? t("weather.calm")
    : `${weather.wind_dir != null && !weather.wind_variable ? `${String(weather.wind_dir).padStart(3, "0")}° ` : ""}${weather.wind_kt} kt`;
  return (
    <Row title={airport.iata || airport.icao} onClick={onSelect}
      detail={conditions.isPending ? t("widgets.loading") : weather ? [weather.temperature_c != null ? `${Math.round(weather.temperature_c)} °C` : null, wind].filter(Boolean).join(", ") : t("widgets.noReport")}
      value={category && <span className={`flight-category category-${category.toLowerCase()}`} title={t(`airportBoard.category.${category}` as TranslationKey)}>{category}</span>} />
  );
}

function BookmarksWidget({ watchlist, aircraft, onOpenWatched }: Pick<WidgetsProps, "watchlist" | "aircraft" | "onOpenWatched">) {
  const t = useT();
  if (!watchlist.length) return <p>{t("widgets.noBookmark")}</p>;
  return <>{watchStatuses(watchlist, aircraft).slice(0, BOOKMARK_ROWS).map(({ entry, live }) => (
    <Row key={entry.icao24} title={entry.label} detail={live ? undefined : t("watch.notInView")} onClick={() => onOpenWatched(entry, live)}
      value={live && (live.on_ground ? t("watch.onGround") : formatAltitude(live.baro_altitude ?? live.geo_altitude))} />
  ))}</>;
}

/** The cards on the left of the map, or in the widgets panel on a phone. */
export function Widgets({ shown, aircraft, traffic, watchlist, airports, onSelectFlight, onSelectAirport, onOpenWatched, onShowAlerts }: WidgetsProps) {
  const t = useT();
  useUnits();
  const content: Record<WidgetId, () => ReactNode> = {
    traffic: () => <TrafficWidget aircraft={aircraft} onSelectFlight={onSelectFlight} />,
    alerts: () => <AlertsWidget traffic={traffic} onSelectFlight={onSelectFlight} onShowAlerts={onShowAlerts} />,
    airports: () => airports.length ? airports.slice(0, AIRPORT_ROWS).map((airport) => <AirportRow key={airport.icao} airport={airport} onSelect={() => onSelectAirport(airport)} />) : <p>{t("widgets.noAirport")}</p>,
    bookmarks: () => <BookmarksWidget watchlist={watchlist} aircraft={aircraft} onOpenWatched={onOpenWatched} />,
  };
  return (
    <AnimatePresence initial={false}>
      {shown.map((id) => (
        <motion.details key={id} open className="widget" layout="position" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98, transition: LEAVE }} transition={PANEL_SPRING}>
          <summary><span>{t(WIDGET_TITLES[id])}</span><ChevronDown size={13} aria-hidden="true" /></summary>
          <div className="widget-body">{content[id]()}</div>
        </motion.details>
      ))}
    </AnimatePresence>
  );
}
