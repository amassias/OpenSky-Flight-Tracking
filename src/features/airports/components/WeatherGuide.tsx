import { useT } from "../../../shared/i18n";
import { ChevronDown } from "../../../shared/components/icons";

/** Kept apart from the airport reports so help never replaces live weather. */
export function WeatherGuide() {
  const t = useT();
  return (
    <details className="conditions-more weather-guide">
      <summary>
        <span>{t("weatherGuide.title")}</span>
        <ChevronDown size={12} className="panel-section-chevron" aria-hidden="true" />
      </summary>
      <div className="conditions-more-body">
        <h3>{t("weatherGuide.observation")}</h3>
        <p>{t("weatherGuide.intro")}</p>
        <h3>{t("weatherGuide.readMetar")}</h3>
        <p className="conditions-note">{t("weatherGuide.example")}</p>
        <p className="raw-report"><code>METAR LFPG 131200Z 24012G22KT 8000 -RA BKN020 15/12 Q1013</code></p>
        <dl className="weather-code-list">
          <dt><code>LFPG 131200Z</code></dt><dd>{t("weatherGuide.station")}</dd>
          <dt><code>24012G22KT</code></dt><dd>{t("weatherGuide.wind")}</dd>
          <dt><code>8000</code></dt><dd>{t("weatherGuide.visibility")}</dd>
          <dt><code>-RA</code></dt><dd>{t("weatherGuide.rain")}</dd>
          <dt><code>BKN020</code></dt><dd>{t("weatherGuide.clouds")}</dd>
          <dt><code>15/12 Q1013</code></dt><dd>{t("weatherGuide.temperature")}</dd>
          <dt><code>CAVOK</code></dt><dd>{t("weatherGuide.cavok")}</dd>
        </dl>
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
