import { Fragment } from "react";
import { decode } from "../metar";
import { useLanguage, useT } from "../../../shared/i18n";
import { ChevronDown } from "../../../shared/components/icons";

/** Kept apart from the airport reports so help never replaces live weather. */
export function WeatherGuide({raw}: {raw?: string | null}) {
  const t = useT();
  const rows = decode(raw ?? "", useLanguage() === "fr");
  return (
    <details className="panel-section weather-guide">
      <summary>
        <span>{t("weatherGuide.title")}</span>
        <ChevronDown size={14} className="panel-section-chevron" aria-hidden="true" />
      </summary>
      <div className="panel-section-body">
        {rows.length > 0 && <>
          <h3>{t("weatherGuide.readMetar")}</h3>
          <dl className="weather-code-list">
            {rows.map(([code, meaning], index) => <Fragment key={index}>
              <dt><code>{code}</code></dt><dd>{code === "CAVOK" ? t("weatherGuide.cavok") : meaning}</dd>
            </Fragment>)}
          </dl>
        </>}
        <p className="conditions-note">{t("weatherGuide.example")}</p>
        <h3>{t("weatherGuide.readTaf")}</h3>
        <p className="raw-report"><code>TAF LFPG 131100Z 1312/1412 24012KT 9999 SCT030 TEMPO 1314/1318 4000 SHRA BKN015</code></p>
        <p>{t("weatherGuide.tafExample")}</p>
        <dl className="weather-code-list">
          <dt><code>FM131600</code></dt><dd>{t("weatherGuide.fm")}</dd>
          <dt><code>BECMG 1316/1318</code></dt><dd>{t("weatherGuide.becmg")}</dd>
          <dt><code>TEMPO</code></dt><dd>{t("weatherGuide.tempo")}</dd>
          <dt><code>PROB30 / PROB40</code></dt><dd>{t("weatherGuide.prob")}</dd>
        </dl>
        <h3>{t("weatherGuide.badges")}</h3>
        <p>{t("weatherGuide.rules")}</p>
        <p>{t("weatherGuide.runway")}</p>
        <p className="conditions-note">{t("weatherGuide.nearby")}</p>
        <a href="https://aviationweather.gov/help/data/" target="_blank" rel="noreferrer">{t("weatherGuide.reference")}</a>
      </div>
    </details>
  );
}
