import { test } from "node:test";
import assert from "node:assert/strict";
import { offlineFeeds } from "./offline.mjs";

test("the local and global traffic fixtures agree and support type and altitude filters", async () => {
  const feeds = offlineFeeds();
  try {
    const read = path => feeds.route({request: () => ({url: () => "http://localhost/api/" + path}), fulfill: ({json}) => json});
    const { states } = await read("live-flights");
    const global = await read("global-snapshot");
    assert.ok(states.some(f => f.baro_altitude < 3000));
    assert.deepEqual(global.aircraft.map(row => row[global.fields.indexOf("icao24")]), states.map(f => f.icao24));
    const { aircraft } = await read("aircraft-by-type?types=A320");
    assert.deepEqual(Object.keys(aircraft), states.filter(f => f.aircraft_type === "A320").map(f => f.icao24));
    assert.ok(Object.keys(aircraft).length);
  } finally { feeds.close(); }
});
