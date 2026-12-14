import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Airport } from "../../../shared/types";
import { useLanguage, useT } from "../../../shared/i18n";
import { useNow } from "../../../shared/hooks/useNow";
import { airportBoardQuery, airportConditionsQuery } from "../airportQueries";
import { localTime, relativeAge, utcOffsetLabel } from "../airportLive";

function AirportSummary({ airport, onSelect }: { airport: Airport; onSelect: (airport: Airport) => void }) {
  const t = useT();
  const language = useLanguage();
  const now = useNow(30_000);
  const conditions = useQuery(airportConditionsQuery(airport.icao));
  const board = useQuery(airportBoardQuery(airport.icao));
  const weather = conditions.data?.weather;
  const movements = board.data;
  return <article>
    <h4>{airport.iata || airport.icao} · {airport.name}</h4>
    <p>{t("airportCompare.localTime", { time: localTime(now, airport.timezone), offset: utcOffsetLabel(now, airport.timezone) })}</p>
    <p>{weather?.raw || t(conditions.isPending ? "airportCompare.loadingWeather" : "airportCompare.noWeather")}</p>
    {weather && <p>METAR {weather.station}{weather.observed_at != null && <> · {localTime(weather.observed_at * 1000, "UTC")} UTC · {relativeAge(weather.observed_at, now, language)}</>}</p>}
    {movements ? <>
      <p>{t("airportCompare.movements", { departures: movements.departures.length, arrivals: movements.arrivals.length })}</p>
      <p>{movements.provider || "ADS-B"} · {localTime(movements.time * 1000, "UTC")} UTC · {relativeAge(movements.time, now, language)}{(movements.degraded || board.isError) && <> · {t("airportCompare.delayed")}</>}</p>
    </> : <p>{t(board.isPending ? "airportCompare.loadingBoard" : "airportCompare.noBoard")}</p>}
    <button className="text-button" type="button" onClick={() => onSelect(airport)}>{t("airportCompare.openBoard")}</button>
  </article>;
}

export function AirportComparison({ favorites, onSelect }: { favorites: Airport[]; onSelect: (airport: Airport) => void }) {
  const t = useT();
  const [firstCode, setFirstCode] = useState(favorites[0].icao);
  const [secondCode, setSecondCode] = useState(favorites[1].icao);
  const first = favorites.find(airport => airport.icao === firstCode) ?? favorites[0];
  const secondChoices = favorites.filter(airport => airport.icao !== first.icao);
  const second = secondChoices.find(airport => airport.icao === secondCode) ?? secondChoices[0];

  return <section className="airport-comparison" aria-label={t("airportCompare.title")}>
    <div className="airport-comparison-grid">
      <div>
        <label>{t("airportCompare.first")} <select value={first.icao} onChange={event => {
          if (event.target.value === second.icao) setSecondCode(first.icao);
          setFirstCode(event.target.value);
        }}>
          {favorites.map(airport => <option key={airport.icao} value={airport.icao}>{airport.iata || airport.icao} · {airport.name}</option>)}
        </select></label>
        <AirportSummary airport={first} onSelect={onSelect} />
      </div>
      <div>
        <label>{t("airportCompare.second")} <select value={second.icao} onChange={event => setSecondCode(event.target.value)}>
          {secondChoices.map(airport => <option key={airport.icao} value={airport.icao}>{airport.iata || airport.icao} · {airport.name}</option>)}
        </select></label>
        <AirportSummary airport={second} onSelect={onSelect} />
      </div>
    </div>
  </section>;
}
