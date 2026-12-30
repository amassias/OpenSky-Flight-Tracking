import { expect, it } from "vitest";
import { areaOf } from "./areas";

it.each([
  ["l'Espagne", [40.4, -3.7], [48.8, 2.3]], ["japan", [36, 138.5], [37.5, 127]], ["Singapore", [1.35, 103.8], [3.1, 101.7]],
  ["the atlantic", [45, -35], [48.8, 2.3]], ["Atlantique", [-10, -20], [40, -100]], ["pacific", [30, -150], [36, 138.5]], ["pacifique", [20, 150], [45, -35]],
  ["méditerranée", [38, 5], [40.4, -3.7]], ["europe", [48.8, 2.3], [56, 93]], ["asie", [56, 93], [48.8, 2.3]], ["USA", [39, -98], [50, -100]],
])("knows what is over %s", async (name, [lat, lon], [otherLat, otherLon]) => {
  const area = (await areaOf(name))!;
  expect([area.contains(lat, lon), area.contains(otherLat, otherLon)]).toEqual([true, false]);
});
it("leaves a city to the airport search", async () => expect(await areaOf("paris")).toBeUndefined());
