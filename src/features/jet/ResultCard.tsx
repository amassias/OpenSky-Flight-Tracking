import { useQuery } from "@tanstack/react-query";
import { aircraftModel, airlineLogo } from "../../shared/aircraftIdentity";
import { altitudeText, speedText, useUnits } from "../../shared/units";
import type { Airport, Flight } from "../../shared/types";
import { formatDuration } from "../../shared/utils";
import { flightCard } from "./flightCard";
import type { Turn } from "./history";
import { LineIcon } from "./lineIcons";
import { routeQuery, withoutBlanks } from "./route";
import { jetText } from "./text";

interface Props {
  turn: Turn;
  /** The aircraft as it flies now, when it is still in view. */
  live?: Flight;
  airports?: ReadonlyMap<string, Airport>;
  /** The latest result shows everything; the ones above it stay short. */
  full: boolean;
  disabled: boolean;
  open: () => void;
}

export function ResultCard({ turn, live, airports, full, disabled, open }: Props) {
  const t = jetText(turn.fr);
  const units = useUnits();
  const item = turn.result!;
  const detailed = full && !!live;
  const route = useQuery({ ...routeQuery(item.callsign), enabled: detailed && !item.route && routeQuery(item.callsign).enabled });
  const flight = live && route.data ? { ...route.data, ...withoutBlanks(live), success: undefined } : live;
  const card = detailed ? flightCard(flight!, airports, Date.now() / 1000) : null;
  const heardAgo = live?.time_position ? Math.floor((Date.now() / 1000 - live.time_position) / 60) : 0;
  const logo = live && airlineLogo(live);
  const known = route.data;
  const board = detailed ? item.route : undefined;
  const from = board?.from ?? airportIn(card?.from, known?.departure_airport_iata);
  const to = board?.to ?? airportIn(card?.to, known?.arrival_airport_iata);
  const left = formatDuration(card?.etaSeconds);
  const about = [item.label, aircraftModel(item.details) ?? item.details].filter(Boolean).join(", ");
  return (
    <button type="button" className="jet-result" disabled={disabled} aria-label={`${t("view")}: ${item.callsign}, ${about}`} onClick={open}>
      <span className="jet-result-id">
        {logo && <img src={logo} alt="" width="28" height="28" />}
        <span>
          <strong>{item.callsign}</strong>
          <small>{about}</small>
        </span>
        <LineIcon name="go" size={16} />
      </span>
      {from && to && (
        <span className="jet-result-route">
          <b>{from}</b>
          {/* How far along it is only means something on a route that holds. */}
          <i style={{ "--done": `${Math.round(card?.percent ?? 0)}%` } as React.CSSProperties} />
          <b>{to}</b>
          <small>{board?.fromCity ?? known?.departure_airport_city ?? ""}</small>
          <small>{board?.toCity ?? known?.arrival_airport_city ?? ""}</small>
        </span>
      )}
      {card && (
        <span className="jet-result-facts">
          {card.phase === "ground" && <span>{t("phase.ground")}</span>}
          {card.altitudeM != null && <span>{altitudeText(card.altitudeM, units)}</span>}
          {live!.velocity != null && card.phase !== "ground" && <span>{speedText(live!.velocity, units)}</span>}
          {left && <span>{t("left", { time: left })}</span>}
          {heardAgo >= 2 && <span>{t("positionAge", { n: heardAgo })}</span>}
          {card.late && heardAgo < 2 && <span>{t("late")}</span>}
          {board ? <span>{board.source === "schedule" ? t("timetable") : board.source ? t(board.source === "usual" ? "usual" : "usualUnsure") : t("board", { code: board.board })}</span> : card.unconfirmed && from && to && <span>{t("usual")}</span>}
        </span>
      )}
      {full && !live && <small>{t("noLonger")}</small>}
    </button>
  );
}

const airportIn = (code?: string | null, iata?: string | null) => (code?.length === 4 && iata ? iata : code);
