import { AnimatePresence, motion } from "motion/react";
import { Segmented } from "../../../shared/components/Segmented";
import { getLanguage, useT } from "../../../shared/i18n";
import { LEAVE, POPOVER_SPRING } from "../../../shared/springs";
import { WEATHER_GROUPS, WEATHER_SECTIONS, type WeatherSection } from "../weatherCatalogue";
import { RAIN_STOPS, HEAVY_RAIN_STOPS, WIND_STOPS } from "../weatherData";
import { WIND_LEVELS, WIND_STYLES, resetWeather, setWeatherEnabled, setWindLevel, setWindStyle, useWeatherEnabled, useWeatherPreferences, useWeatherStatuses, type WeatherStatus } from "../weatherState";

const thumbnails = import.meta.glob<string>("../thumbnails/*.webp", {
  eager: true,
  import: "default",
  query: "?no-inline",
});

const utcTime = (seconds: number) => new Date(seconds * 1000).toISOString().slice(11, 16);

function useStatusText() {
  const t = useT();
  return (status: WeatherStatus | undefined) => {
    if (!status || status.state === "loading") return t("weather.status.loading");
    if (status.state === "error") return t("weather.status.error");
    const time = status.time == null ? (status.timeUnknown ? t("weather.time.unknown") : null)
      : status.timeKind === "published" ? t("weather.time.published", { date: new Date(status.time * 1000).toLocaleDateString(getLanguage(), { timeZone: "UTC", day: "numeric", month: "long" }) })
      : t(`weather.time.${status.timeKind ?? "observed"}`, { time: utcTime(status.time) });
    const run = status.runAt == null ? null : t("weather.time.run", { time: utcTime(status.runAt) });
    return [status.state === "empty" ? t("weather.status.empty") : null, [time, run].filter(Boolean).join(", ") || null, status.partial ? t("weather.status.partial") : null].filter(Boolean).join(". ");
  };
}

type Stops = typeof WIND_STOPS;
/** The colours of a gridded layer with the values they stand for. */
function Scale({ stops, unit }: { stops: Stops; unit: string }) {
  const visible = stops.filter(([, , , , alpha]) => alpha > 0);
  return (
    <div className="weather-scale">
      <div>{visible.map(([value, red, green, blue]) => <span key={value}><i style={{ background: `rgb(${red}, ${green}, ${blue})` }} />{value}</span>)}</div>
      <small>{unit}</small>
    </div>
  );
}

/** What only matters while the layer is on the map: its time, its source and its colours. */
function LayerOptions({ section }: { section: WeatherSection }) {
  const t = useT();
  const { windLevel, windStyle } = useWeatherPreferences();
  const text = useStatusText()(useWeatherStatuses()[section.id]);
  return (
    <div className="weather-options">
      <p className="weather-status"><span role="status">{text}</span> <a href={section.source.url} target="_blank" rel="noreferrer">{section.source.name}</a></p>
      {section.id === "wind" && <>
        <Segmented label={t("weather.windLevel")} value={windLevel} onChange={setWindLevel} columns={4} options={WIND_LEVELS.map((value) => ({ value, label: value }))} />
        <Segmented label={t("weather.windStyle")} value={windStyle} onChange={setWindStyle} options={WIND_STYLES.map((value) => ({ value, label: t(`weather.windStyle.${value}`) }))} />
        {windStyle !== "barbs" && <Scale stops={WIND_STOPS} unit="kt" />}
      </>}
      {section.id === "precipitation" && <Scale stops={RAIN_STOPS} unit="mm/h" />}
      {section.id === "heavyPrecipitation" && <Scale stops={HEAVY_RAIN_STOPS} unit="mm/h" />}
    </div>
  );
}

/** Every weather layer, as a picture to press and one sentence. */
export function WeatherPanel() {
  const t = useT();
  const enabled = useWeatherEnabled();
  const any = WEATHER_SECTIONS.some(({ id }) => enabled(id));
  return (
    <>
      {WEATHER_GROUPS.map((group) => (
        <section key={group} className="weather-group" aria-label={t(`weather.group.${group}`)}>
          <h3>{t(`weather.group.${group}`)}</h3>
          {WEATHER_SECTIONS.filter((section) => section.group === group).map((section) => {
            const on = enabled(section.id);
            return (
              <div key={section.id} className="weather-layer">
                <label className="weather-row">
                  <input type="checkbox" role="switch" aria-label={t(section.titleKey)} aria-describedby={`weather-description-${section.id}`} checked={on} onChange={(event) => setWeatherEnabled(section.id, event.target.checked)} />
                  <span className="weather-thumb">
                    <img src={thumbnails[`../thumbnails/${section.id}.webp`]} width={104} height={64} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />
                    <b aria-hidden="true">{t(on ? "weather.on" : "weather.off")}</b>
                  </span>
                  <span className="weather-text"><strong>{t(section.titleKey)}</strong><small id={`weather-description-${section.id}`}>{t(section.descriptionKey)}</small></span>
                </label>
                <AnimatePresence initial={false}>
                  {on && <motion.div className="weather-reveal" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0, transition: LEAVE }} transition={POPOVER_SPRING}><LayerOptions section={section} /></motion.div>}
                </AnimatePresence>
              </div>
            );
          })}
        </section>
      ))}
      {any && <div className="dock-panel-actions"><button type="button" className="popover-reset" onClick={resetWeather}>{t("dock.resetWeather")}</button></div>}
    </>
  );
}
