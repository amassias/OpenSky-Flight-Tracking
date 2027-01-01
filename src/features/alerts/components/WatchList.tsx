import { useLayoutEffect, useRef, useState } from "react";
import { WATCHLIST_LIMIT, isWatched, watchStatuses, type WatchEntry } from "../watchlist";
import { formatAltitude } from "../../../shared/utils";
import type { LiveAircraft } from "../../../shared/types";
import { X } from "../../../shared/components/icons";
import { requestFrame } from "../../map/mapCommands";
import { useT } from "../../../shared/i18n";

interface WatchListProps {
  entries: readonly WatchEntry[];
  live: readonly LiveAircraft[];
  onOpen: (entry: WatchEntry, live: LiveAircraft | null) => void;
  onRemove: (entry: WatchEntry) => void;
  onRestore?: (entry: WatchEntry, index: number) => void;
  notify?: { enabled: boolean; blocked: boolean; onToggle: () => void };
}

/** Aircraft the visitor saved, with whether each one is in the current live view. */
export function WatchList({ entries, live, onOpen, onRemove, onRestore, notify }: WatchListProps) {
  const t = useT();
  const [removed, setRemoved] = useState<{ entry: WatchEntry; index: number } | null>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const restored = useRef<HTMLButtonElement>(null);
  const canUndo = removed && onRestore && entries.length < WATCHLIST_LIMIT && !isWatched(entries, removed.entry.icao24);
  useLayoutEffect(() => {
    if (!removed) return;
    if (restored.current) {
      restored.current.focus();
      setRemoved(null);
    } else {
      undo.current?.focus();
    }
  }, [removed, canUndo]);
  const statuses = watchStatuses(entries, live);
  return (
    <section className="watch-list" aria-label={t("watch.aria")}>
      <h2>{t("watch.title")}</h2>
      {canUndo && <div className="watch-undo">
        <span role="status">{t("watch.removed", { label: removed.entry.label })}</span>
        <button type="button" className="text-button" ref={undo}
          onClick={() => onRestore(removed.entry, removed.index)}>{t("watch.undo")}</button>
      </div>}
      {!statuses.length && <p className="conditions-note">{t("watch.empty")}</p>}
      {notify && statuses.length > 0 && <div className="watch-notify">
        <label className="switch-row">
          <span><strong>{t("watch.notify")}</strong><small>{notify.blocked ? t("watch.notifyBlocked") : notify.enabled ? t("watch.notifyOn") : t("watch.notifyOff")}</small></span>
          <input type="checkbox" role="switch" checked={notify.enabled && !notify.blocked} disabled={notify.blocked} onChange={notify.onToggle} />
          <i aria-hidden="true" />
        </label>
      </div>}
      {statuses.filter(({ live: aircraft }) => aircraft?.latitude != null && aircraft?.longitude != null).length > 1 && (
        <button type="button" className="text-button watch-frame" onClick={() => requestFrame({
          points: statuses.flatMap(({ live: aircraft }) => aircraft && aircraft.latitude != null && aircraft.longitude != null ? [[aircraft.latitude, aircraft.longitude] as [number, number]] : []),
        })}>{t("watch.frame")}</button>
      )}
      {statuses.map(({ entry, live: aircraft }) => (
        <div className="watch-row" key={entry.icao24}>
          <button type="button" className="watch-open" ref={removed?.entry.icao24 === entry.icao24 ? restored : undefined} onClick={() => onOpen(entry, aircraft)}>
            <strong className="mono">{entry.label}</strong>
            <span className={aircraft ? "watch-state in-view" : "watch-state"}>
              {aircraft ? t("watch.inView", { state: aircraft.on_ground ? t("watch.onGround") : formatAltitude(aircraft.baro_altitude ?? aircraft.geo_altitude) }) : t("watch.notInView")}
            </span>
            {entry.registration && entry.registration !== entry.label && <small>{entry.registration}</small>}
          </button>
          <button type="button" className="icon-button" onClick={() => {
            if (onRestore) setRemoved({ entry, index: entries.indexOf(entry) });
            onRemove(entry);
          }} aria-label={t("watch.stopLabel", { label: entry.label })} title={t("watch.stop")}><X size={14} /></button>
        </div>
      ))}
    </section>
  );
}
