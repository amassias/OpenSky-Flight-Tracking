import type { TranslationKey } from "../../shared/i18n";

export const WEATHER_GROUPS = ["airports", "sky", "wind", "hazards", "regional"] as const;
export type WeatherGroup = (typeof WEATHER_GROUPS)[number];

export type WeatherLayerId =
  | "airportWeather"
  | "clouds" | "precipitation" | "heavyPrecipitation" | "radar" | "radarNorthAmerica" | "radarAustralia"
  | "wind"
  | "sigmet" | "highLevel" | "turbulence" | "icing" | "lightning" | "volcanic";

export interface WeatherSection {
  id: WeatherLayerId;
  group: WeatherGroup;
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
  /** Who publishes the data. Shown as is, in both languages. */
  source: { name: string; url: string };
  refreshMs: number;
  /** 0 to 1, chosen so the traffic stays readable on top. */
  opacity: number;
}

const MINUTE = 60_000;
const NOAA_AWC = { name: "NOAA Aviation Weather Center", url: "https://aviationweather.gov/" };
const NOAA_GFS = { name: "NOAA GFS", url: "https://registry.opendata.aws/noaa-gfs-bdp-pds/" };
const RAINVIEWER = { name: "RainViewer", url: "https://www.rainviewer.com/" };

const section = (id: WeatherLayerId, group: WeatherGroup, source: WeatherSection["source"], minutes: number, opacity: number): WeatherSection => ({
  id, group, titleKey: `weather.${id}.title`, descriptionKey: `weather.${id}.description`, source, refreshMs: minutes * MINUTE, opacity,
});

/** Every weather section, in the order a panel lists them. */
export const WEATHER_SECTIONS: readonly WeatherSection[] = [
  section("airportWeather", "airports", NOAA_AWC, 5, 1),
  section("radar", "sky", RAINVIEWER, 5, 0.6),
  section("radarNorthAmerica", "regional", { name: "Environment and Climate Change Canada", url: "https://eccc-msc.github.io/open-data/licence/readme_en" }, 6, 0.7),
  section("radarAustralia", "regional", RAINVIEWER, 5, 0.6),
  section("clouds", "sky", { name: "EUMETSAT", url: "https://view.eumetsat.int/" }, 10, 0.5),
  section("precipitation", "sky", NOAA_GFS, 30, 0.65),
  section("heavyPrecipitation", "sky", NOAA_GFS, 30, 0.75),
  section("wind", "wind", NOAA_GFS, 30, 0.7),
  section("sigmet", "hazards", NOAA_AWC, 5, 0.9),
  section("highLevel", "hazards", NOAA_AWC, 5, 0.9),
  section("turbulence", "hazards", NOAA_AWC, 5, 0.9),
  section("icing", "hazards", NOAA_AWC, 5, 0.9),
  section("lightning", "hazards", { name: "NOAA nowCOAST, EUMETSAT", url: "https://nowcoast.noaa.gov/" }, 5, 0.9),
  section("volcanic", "hazards", { name: "Smithsonian GVP / USGS, NOAA AWC", url: "https://volcano.si.edu/reports_weekly.cfm" }, 5, 0.9),
];

export const weatherSection = (id: WeatherLayerId) => WEATHER_SECTIONS.find((item) => item.id === id)!;
