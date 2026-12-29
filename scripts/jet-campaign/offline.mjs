import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

// Keep a single local catalogue in memory. All other feeds are synthetic or unavailable.
export function offlineFeeds() {
  const process = spawn("python3", ["-u", "-c", `
import contextlib, sys, json
with contextlib.redirect_stdout(sys.stderr):
    from backend.api_handlers import ApiHandlersMixin
    catalogue = ApiHandlersMixin()
for line in sys.stdin:
    with contextlib.redirect_stdout(sys.stderr):
        result = catalogue.handle_search_airports(json.loads(line), 12)
    print(json.dumps(result))
`], { stdio: ["pipe", "pipe", "inherit"] });
  const pending = [];
  createInterface({ input: process.stdout }).on("line", line => pending.shift()?.(JSON.parse(line)));
  process.on("exit", () => pending.splice(0).forEach(resolve => resolve([])));
  return {
    close: () => process.stdin.end(),
    async route(route) {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/search-airports") {
        const json = await new Promise(resolve => {
          if (process.exitCode !== null) return resolve([]);
          pending.push(resolve);
          process.stdin.write(JSON.stringify(url.searchParams.get("q") || "") + "\n");
        });
        return route.fulfill({ json });
      }
      const time = Math.floor(Date.now()/1000);
      const fleet = [
        ["AFR", "Air France", "A388"], ["DLH", "Lufthansa", "A320"], ["EZY", "easyJet", "A321"],
        ["QTR", "Qatar Airways", "A359"], ["BAW", "British Airways", "B789"], ["RYR", "Ryanair", "B738"],
        ["THY", "Turkish Airlines", "A333"], ["UAE", "Emirates", "B77W"],
      ];
      const states = fleet.map(([prefix, airline_name, aircraft_type], i) => ({
        icao24: (0xabc123+i).toString(16), callsign: prefix + (123+i), airline_name, aircraft_type,
        latitude: 49 + i * 0.025, longitude: 2.5 - i * 0.07, velocity: 150 + 12*i,
        time_position: time, fix_age: 0, on_ground: false, baro_altitude: 2100 + 1600*i,
      }));
      if (url.pathname === "/api/live-flights") return route.fulfill({ json: { time, count: states.length, states } });
      if (url.pathname === "/api/global-snapshot") {
        const fields = Object.keys(states[0]);
        return route.fulfill({ json: { time, fields, aircraft: states.map(item => fields.map(key => item[key])) } });
      }
      if (url.pathname === "/api/aircraft-by-type") {
        const types = (url.searchParams.get("types") || "").split(",");
        const matching = states.filter(item => types.includes(item.aircraft_type));
        return route.fulfill({ json: { aircraft: Object.fromEntries(matching.map(item => [item.icao24, item.aircraft_type])) } });
      }
      if (url.pathname === "/api/health") return route.fulfill({ json: { success: true, live_available: true } });
      return route.fulfill({ status: 503, json: { success: false, available: false, flights: [] } });
    },
  };
}
