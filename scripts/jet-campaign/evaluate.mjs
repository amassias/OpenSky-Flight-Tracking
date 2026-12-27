// Scores one recorded message against its criteria. Kept apart from the runner so that stored results can
// be scored again after a criterion is found to be wrong, without sending anything.

const plain = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u00a0\u202f]/g, " ").replace(/’/g, "'");
// A bare airport or airline code is matched as a word, in capitals: "NCE" is not in "France".
const pattern = (source) => (/^[A-Z]{3,4}$/.test(source) ? new RegExp(`\\b${source}\\b`) : new RegExp(plain(source), "i"));

const SETTING_KEYS = {
  satellite: ["skytrace-basemap", "satellite", "street"], dark: ["skytrace-theme", "\"dark\"", "\"light\""], relief: ["skytrace-relief", "on", "off"],
  tilt: ["skytrace-3d", "on", "off"], density: ["skytrace-density", "on", "off"], surface: ["skytrace-surface", "on", "off"],
  labels: ["skytrace-labels", "true", "false"], trails: ["skytrace-trails", "true", "false"], airports: ["skytrace-airport-pins", "true", "false"],
  metric: ["skytrace-units", "metric", "aviation"], english: ["skytrace-language", "en", "fr"],
};
const weatherOn = (storage, id) => {
  if (id === "radar" || id === "clouds") return storage[`skytrace-${id}`] === "on";
  try { return JSON.parse(storage["skytrace-weather"] ?? "{}").on?.[id] === true; } catch { return false; }
};

function effectFailures(effect, row) {
  const failures = [];
  const storage = row.storage ?? {}, params = row.params ?? {};
  for (const [id, on] of Object.entries(effect.weather ?? {})) if (weatherOn(storage, id) !== on) failures.push(`weather ${id} is not ${on}`);
  if (effect.weatherCleared && ["radar", "clouds", "wind", "lightning", "icing"].some((id) => weatherOn(storage, id))) failures.push("weather still shown");
  if (effect.setting) {
    const [name, value] = effect.setting;
    const [key, on, off] = SETTING_KEYS[name];
    const stored = storage[key];
    if (value ? stored !== on : stored !== off) failures.push(`setting ${name} is ${stored}`);
  }
  // The address bar carries the open airport; filters show on the chip over the map and in storage.
  let filters = {};
  try { filters = JSON.parse(storage["skytrace-filters"] ?? "{}"); } catch { /* none stored */ }
  const chip = plain(row.chip);
  for (const [names, expected] of Object.entries(effect.url ?? {})) {
    let met;
    if (names === "airport") met = params.airport && pattern(expected).test(params.airport);
    else if (names === "ground") met = filters.hideGround === true;
    else if (names === "minFt" || names === "maxFt") met = String(filters[names === "minFt" ? "minAltitudeFt" : "maxAltitudeFt"]) === expected;
    else met = pattern(names === "type" ? "A320|A321|A350|A380|787|737|777|A330|A20N" : expected).test(chip);
    if (!met) failures.push(`filter ${names}!=${expected}`);
  }
  if (effect.noFilters && (chip || filters.hideGround)) failures.push("filters still set");
  if (effect.menu && !(row.expanded ?? []).some((label) => pattern(effect.menu).test(plain(label)))) failures.push(`menu ${effect.menu} not open`);
  return failures;
}

/** "pass", "fail", "blocked" (no model was available) or "unscored" (the model was stubbed). */
export function score(expect, row) {
  if (row.error) return { status: "fail", failures: [row.error] };
  if (expect.local && row.calls.length) return { status: "fail", failures: ["left for the model, expected a local answer"] };
  if (row.calls.some((call) => call.stubbed)) return { status: "unscored", failures: [] };
  if (row.calls.length && row.calls.every((call) => call.reason === "quota" || call.reason === "busy" || call.reason === "unavailable" || call.skipped))
    return { status: "blocked", failures: [] };
  const text = plain(`${row.answer} ${row.card ?? ""}`);
  const failures = [];
  for (const source of expect.has ?? []) if (!pattern(source).test(text)) failures.push(`missing /${source}/`);
  for (const source of expect.not ?? []) if (pattern(source).test(text)) failures.push(`forbidden /${source}/`);
  if (expect.any && !expect.any.some((source) => pattern(source).test(text))) failures.push(`none of ${expect.any.join(" , ")}`);
  if (expect.effect) failures.push(...effectFailures(expect.effect, row));
  return { status: failures.length ? "fail" : "pass", failures };
}
