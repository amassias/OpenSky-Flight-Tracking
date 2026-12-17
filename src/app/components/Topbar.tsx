import { useEffect, useState, type ReactNode } from "react";
import { useNow } from "../../shared/hooks/useNow";
import { Moon, Plane, PlaneTakeoff, Sun } from "../../shared/components/icons";
import { CircleHelp, KeyboardIcon } from "../../shared/components/customIcons";
import type { HealthResponse, MapTheme } from "../../shared/types";
import { useT } from "../../shared/i18n";
import type { LiveCause } from "../../features/map/liveStatus";

interface TopbarProps {
  health?: HealthResponse;
  healthPending: boolean;
  healthFailed?: boolean;
  livePaused?: boolean;
  liveCause?: LiveCause | null;
  theme: MapTheme;
  /** Global search, rendered in the centre of the bar. */
  search?: ReactNode;
  onToggleTheme: (origin?: { x: number; y: number }) => void;
  onToggleControls?: () => void;
  onShowTour?: () => void;
  onPlanTrip?: () => void;
  onShowShortcuts?: () => void;
}

function UtcClock() {
  const now = useNow(1000);
  return <span className="mono">{new Date(now).toISOString().slice(11, 19)} UTC</span>;
}

function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

export function Topbar({ health, healthPending, healthFailed, livePaused, liveCause, theme, search, onToggleTheme, onShowTour, onShowShortcuts, onPlanTrip }: TopbarProps) {
  const online = useOnline();
  const t = useT();
  const liveAvailable = online && (health?.live_available ?? health?.credentials_configured);
  const channel = !online ? "offline"
    : healthPending ? "connecting"
    : healthFailed ? "unavailable"
    : !liveAvailable ? "historyOnly"
    : livePaused ? "paused"
    : liveCause ? "delayed"
    : "live";
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark"><Plane size={16} aria-hidden="true" /></span>
        <strong>SkyTrace</strong>
      </div>

      <div className="topbar-search">{search}</div>

      <div className="topbar-actions">
        <div className="topbar-status" aria-label={t("topbar.connectionStatus")}>
          <span className={`system-dot ${channel === "live" ? "online" : "warning"}`} />
          <span className="topbar-channel">{t(`topbar.${channel}`)}</span>
          <span className="separator" />
          <UtcClock />
        </div>
        {onPlanTrip && <button className="trip-button" type="button" onClick={onPlanTrip} title={t("trip.open")} aria-label={t("trip.open")}><PlaneTakeoff size={16} aria-hidden="true" /><span className="trip-long">{t("trip.open")}</span><span className="trip-short">{t("trip.short")}</span></button>}
        {onShowShortcuts && <button className="icon-button topbar-shortcuts" type="button" onClick={onShowShortcuts} aria-label={t("topbar.shortcuts")} title={t("topbar.shortcutsHint")} aria-keyshortcuts="?"><KeyboardIcon size={17} /></button>}
        {onShowTour && <button className="icon-button" type="button" onClick={onShowTour} aria-label={t("topbar.tour")} title={t("topbar.tour")}><CircleHelp size={17} /></button>}
        <button className="icon-button" type="button" onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          onToggleTheme({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
        }} aria-label={t(theme === "dark" ? "topbar.useLightMap" : "topbar.useDarkMap")} title={t(theme === "dark" ? "topbar.useLightMapKey" : "topbar.useDarkMapKey")}>
          {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>
    </header>
  );
}
