import { AirportComparison } from "./AirportComparison";
import { useT } from "../../../shared/i18n";
import { useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { THUMB_SPRING } from "../../../shared/springs";
import { CalendarDays, ChevronDown, Heart, Share2 } from "../../../shared/components/icons";
import { AirportSearch } from "./AirportSearch";
import { PanelBoundary } from "../../../shared/components/PanelBoundary";
import { AirportConditions, AirportDetails, LiveBoard } from "./AirportLive";
import type { Airport, Flight, FlightMode, LiveAircraft } from "../../../shared/types";
import { todayUtc } from "../../../shared/utils";

export type AirportView = "live" | "history";

interface AirportTabProps {
  selected: Airport | null;
  popular: Airport[];
  recent: Airport[];
  favorites: Airport[];
  date: string;
  mode: FlightMode;
  view: AirportView;
  onDateChange: (date: string) => void;
  onModeChange: (mode: FlightMode) => void;
  onViewChange: (view: AirportView) => void;
  onSelect: (airport: Airport) => void;
  onClear: () => void;
  onToggleFavorite: (airport: Airport) => void;
  /** Shares the current URL, which already names the open airport. */
  onShare?: () => void;
  /** Forgets the recently opened airports kept in this browser. */
  onClearRecent?: () => void;
  selectedIcao24: string | null;
  liveAircraft?: readonly LiveAircraft[];
  onSelectFlight: (flight: Flight) => void;
  onPreviewFlight?: (flight: Flight | null) => void;
  /** Present once an airport has been opened; describes the recorded-history board. */
  heading: { title: string; subtitle: string } | null;
  /** The recorded-history board (stats and flight list). */
  children: ReactNode;
}

function ShortcutList({ airports, onSelect }: { airports: Airport[]; onSelect: (airport: Airport) => void }) {
  return (
    <div className="shortcut-list">
      {airports.map((airport) => (
        <button key={airport.icao} type="button" onClick={() => onSelect(airport)}>
          <span className="mono">{airport.iata || airport.icao}</span>
          <span>{airport.name}</span>
        </button>
      ))}
    </div>
  );
}

/** A text tab of the board; the underline slides to the one that is open. */
function BoardTab({ open, label, onOpen }: { open: boolean; label: string; onOpen: () => void }) {
  const reducedMotion = useReducedMotion();
  return (
    <button type="button" aria-pressed={open} onClick={onOpen}>
      {label}
      {open && <motion.span layoutId={reducedMotion ? undefined : "board-tab-line"} className="board-tab-line" transition={THUMB_SPRING} />}
    </button>
  );
}

/** The UTC day `days` after an ISO `YYYY-MM-DD` date. */
function shiftDate(date: string, days: number) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export function AirportTab({
  selected, popular, recent, favorites, date, mode, view, onDateChange, onModeChange, onViewChange, onSelect, onClear,
  onToggleFavorite, onShare, onClearRecent, selectedIcao24, liveAircraft, onSelectFlight, onPreviewFlight, heading, children,
}: AirportTabProps) {
  const t = useT();
  const [comparing, setComparing] = useState(false);
  // Named after its airport, so opening another one starts on its board.
  const [detailsOf, setDetailsOf] = useState<string | null>(null);
  const showDetails = selected != null && detailsOf === selected.icao;
  const favoriteCodes = new Set(favorites.map((airport) => airport.icao));
  const recentOnly = recent.filter((airport) => !favoriteCodes.has(airport.icao));
  const favorite = selected ? favorites.some((item) => item.icao === selected.icao) : false;
  return (
    <div className={`airport-tab ${selected ? "has-airport" : ""}`}>
      <div className="airport-form">
        <AirportSearch
          selected={selected}
          popular={popular}
          recent={recent}
          favorites={favorites}
          onSelect={onSelect}
          onClear={onClear}
          onToggleFavorite={onToggleFavorite}
        />
      </div>

      {favorites.length >= 2 && <button type="button" className="text-button airport-compare-toggle" aria-expanded={comparing} onClick={() => setComparing(value => !value)}>{t("airportCompare.title")}</button>}
      {comparing && favorites.length >= 2 ? (
        <AirportComparison favorites={favorites} onSelect={airport => {
          setComparing(false);
          onViewChange("live");
          onSelect(airport);
        }} />
      ) : selected ? (
        <>
          <header className="airport-identity">
            <div>
              <h2><span className="mono">{selected.iata || selected.icao}</span> {selected.name}</h2>
              <p>{[selected.city, selected.country].filter(Boolean).join(", ")}</p>
            </div>
            <div className="airport-identity-actions">
            {onShare && <button type="button" className="icon-button" aria-label={t("airportBoard.share")} title={t("airportBoard.share")} onClick={onShare}><Share2 size={14} /></button>}
            <button type="button" className={`icon-button favorite-toggle ${favorite ? "selected" : ""}`} aria-label={favorite ? t("airportBoard.removeFavorite") : t("airportBoard.addFavorite")} aria-pressed={favorite} onClick={() => onToggleFavorite(selected)}><Heart size={14} /></button>
            </div>
          </header>

          <PanelBoundary label="current conditions" resetKey={selected.icao}>
            <AirportConditions key={selected.icao} airport={selected} />
          </PanelBoundary>

          <div className="board-controls" role="group" aria-label={t("airportBoard.view")}>
            {(["departure", "arrival"] as const).map(option => (
              <BoardTab key={option} open={!showDetails && view === "live" && mode === option} label={t(option === "departure" ? "airportBoard.departure" : "airportBoard.arrival")} onOpen={() => {
                setDetailsOf(null);
                onModeChange(option);
                onViewChange("live");
              }} />
            ))}
            <BoardTab open={!showDetails && view === "history"} label={t("airportBoard.history")} onOpen={() => { setDetailsOf(null); onViewChange("history"); }} />
            <BoardTab open={showDetails} label={t("airportBoard.details")} onOpen={() => setDetailsOf(selected.icao)} />
          </div>

          {showDetails ? (
            <AirportDetails airport={selected} liveAircraft={liveAircraft} />
          ) : view === "live" ? (
            <LiveBoard airport={selected} mode={mode} selectedIcao24={selectedIcao24} liveAircraft={liveAircraft} onSelect={onSelectFlight} onPreview={onPreviewFlight} />
          ) : (
            <>
              <div className="history-controls">
                <div className="date-stepper">
                  <button type="button" className="icon-button date-step date-step-prev" aria-label={t("airportBoard.previous")} title={t("airportBoard.previous")} onClick={() => onDateChange(shiftDate(date, -1))}><ChevronDown size={13} /></button>
                  <label className="date-control">
                    <span className="control-shell"><CalendarDays size={14} aria-hidden="true" /><input type="date" aria-label={t("airportBoard.date")} value={date} max={todayUtc()} onClick={(event) => {
                      // The native picker icon is hidden for room; the whole field opens it.
                      try { event.currentTarget.showPicker?.(); } catch { /* not allowed here */ }
                    }} onChange={(event) => event.target.value && onDateChange(event.target.value)} /></span>
                  </label>
                  <button type="button" className="icon-button date-step date-step-next" aria-label={t("airportBoard.next")} title={t("airportBoard.next")} disabled={date >= todayUtc()} onClick={() => onDateChange(shiftDate(date, 1))}><ChevronDown size={13} /></button>
                </div>
                <select className="history-movement" aria-label={t("airportBoard.movement")} value={mode} onChange={event => onModeChange(event.target.value as FlightMode)}>
                  <option value="departure">{t("airportBoard.departure")}</option>
                  <option value="arrival">{t("airportBoard.arrival")}</option>
                </select>
              </div>
              {heading && (
                <header className="board-heading">
                  <div>
                    <h3>{heading.title}</h3>
                    {heading.subtitle !== selected.name && <p>{heading.subtitle}</p>}
                  </div>
                </header>
              )}
              {children}
            </>
          )}
        </>
      ) : (
        <div className="airport-shortcuts">
          {favorites.length > 0 && <>
            <h3><Heart size={11} aria-hidden="true" /> {t("airportBoard.favorites")}</h3>
            <ShortcutList airports={favorites} onSelect={onSelect} />
          </>}
          {recentOnly.length > 0 && <>
            <h3>{t("airportBoard.recent")}{onClearRecent && <button type="button" className="shortcuts-clear" onClick={onClearRecent}>{t("airportBoard.clear")}</button>}</h3>
            <ShortcutList airports={recentOnly.slice(0, favorites.length ? 3 : 6)} onSelect={onSelect} />
          </>}
          <h3>{t("airportBoard.popular")}</h3>
          <ShortcutList airports={popular.slice(0, 8)} onSelect={onSelect} />
        </div>
      )}
    </div>
  );
}
