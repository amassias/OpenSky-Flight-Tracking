import { jetText } from "./text";
import { describe, expect, it } from "vitest";
import type { Airport, Flight } from "../../shared/types";
import { aboutFlight, readSky, skyAirlines, skyNearest, skySummary, skySurprise, worldCount } from "./sky";

const flight = (callsign: string, more: Partial<Flight> = {}) => ({
  icao24: callsign.toLowerCase(), callsign, latitude: 48, longitude: 2, on_ground: false, baro_altitude: 10_000, velocity: 230, vertical_rate: 0,
  time_position: Date.now() / 1000, ...more,
}) as unknown as Flight;

describe("reading an open question", () => {
  it.each([
    ["surprends-moi", { kind: "surprise" }], ["What's interesting in the sky right now?", { kind: "surprise" }],
    ["résume le trafic", { kind: "summary", world: false }], ["Summarize the traffic here", { kind: "summary", world: false }], ["what's happening in the sky", { kind: "summary", world: false }],
    ["combien d'avions en vol dans le monde ?", { kind: "summary", world: true }], ["How many planes are flying right now?", { kind: "summary", world: true }],
    ["Which airlines are here?", { kind: "airlines" }], ["quelles compagnies volent ici ?", { kind: "airlines" }],
    ["Quel est l'avion le plus proche de Paris ?", { kind: "nearest", place: "paris" }], ["which plane is closest to Lyon", { kind: "nearest", place: "lyon" }],
    ["closest plane", { kind: "nearest" }], ["quel avion passe au-dessus de moi", { kind: "nearest" }], ["what's flying over my house?", { kind: "nearest" }],
    ["Que fait cet avion ?", { kind: "story" }], ["pourquoi tourne-t-il en rond ?", { kind: "story" }], ["what has it been doing", { kind: "story" }], ["raconte-moi ce vol", { kind: "story" }],
    ["What gate does it leave from?", { kind: "gate" }], ["Quelle porte pour ce vol ?", { kind: "gate" }],
  ])("%s", (question, wanted) => expect(readSky(question)).toEqual(wanted));

  it.each([
    ["Où est le vol AF1 ?", "AF1", "position"], ["does QR40 fly now", "QR40", "position"], ["How fast is flight AF123?", "AF123", "speed"],
    ["quelle est la vitesse du vol AF123", "AF123", "speed"], ["altitude du vol BA9", "BA9", "altitude"], ["when does flight AF123 land?", "AF123", "eta"],
    ["où va le vol AF123", "AF123", "destination"],
  ])("%s", (question, code, fact) => expect(readSky(question, code)).toEqual({ kind: "fact", fact }));

  it.each([
    "combien d'A380 a Emirates ?", "how many planes does Delta have", "combien d'avions ici", "pourquoi les avions volent", "montre les A380", "quel temps à Nice ?",
    "pourquoi un avion tourne en rond avant d'atterrir ?", "quelles compagnies volent vers Tokyo ?", "what is a gate?",
  ])("leaves %s alone", (question) => expect(readSky(question)).toBeUndefined());
  it("leaves a question that says more than one fact to the model", () => expect(readSky("why is flight AF123 so slow today", "AF123")).toBeUndefined());
});

describe("answering from the positions", () => {
  const traffic = [
    flight("AFR1", { aircraft_type: "A320", vertical_rate: 8 }), flight("AFR2", { aircraft_type: "A388", baro_altitude: 11_500 }),
    flight("DLH3", { velocity: 280, vertical_rate: -6 }), flight("BAW4", { on_ground: true }), flight("OLD5", { time_position: Date.now() / 1000 - 600 }),
  ];
  it("sums a view up without the old positions, and shows what stands out", () => {
    const { answer, flights } = skySummary(traffic, false);
    expect(answer).toContain("3 aircraft in the air in this view, 1 on the ground. 1 climbing, 1 descending.");
    expect(answer).toContain("Air France (2)");
    expect(answer).toContain("The fastest is DLH3");
    expect(flights!.map((item) => item.callsign)).toEqual(["AFR2", "DLH3"]);
  });
  it("counts airlines, and the world only with its limits", () => {
    expect(skyAirlines(traffic, true).answer).toMatch(/^3 compagnies dans cette vue : Air France \(2\)/);
    expect(worldCount(traffic, false, false).answer).toContain("tracking 3 aircraft");
    expect(worldCount(null, false, false).notice).toBe(true);
  });
  it("surprises with the rarest aircraft, then with another one", () => {
    const rare = [...traffic, flight("GTI6", { aircraft_type: "BLCF" })];
    expect(skySurprise(rare, new Set(), true).flights![0].callsign).toBe("GTI6");
    expect(skySurprise(rare, new Set(["gti6"]), true).flights![0].callsign).toBe("AFR2");
    expect(skySurprise([...rare, flight("BOX7", { aircraft_type: "MD11" })], new Set(["gti6", "afr2"]), true, undefined, new Set(["BLCF", "A388"])).flights![0].callsign).toBe("BOX7");
    expect(skySurprise([flight("AFR1")], new Set(), true)).toMatchObject({ notice: true });
  });
  it("finds the closest one, never an old position nor one on the ground", () => {
    const near = [flight("FAR1", { latitude: 50 }), flight("NEAR2", { latitude: 48.9 }), flight("GND3", { latitude: 48.85, on_ground: true })];
    const found = skyNearest(near, [48.85, 2], "Paris", false);
    expect(found.answer).toMatch(/^The closest to Paris is NEAR2, 5\.6 km away \(N\), at 32,808 ft\.$/);
    expect(found.flights!.map((item) => item.callsign)).toEqual(["NEAR2", "FAR1"]);
  });
  it("says where a named flight is and what it lacks", () => {
    const airports = new Map([["LFPO", { icao: "LFPO", iata: "ORY", name: "Orly", city: "Paris", latitude: 48.7, longitude: 2.4 } as Airport]]);
    const screen = { flight: flight("AFR1"), traffic, fr: false, airports };
    expect(aboutFlight({ kind: "fact", fact: "position" }, screen)).toBe("AFR1 is in the air, 83 km from Orly, Paris (ORY) (32,808 ft, 447 kt).");
    expect(aboutFlight({ kind: "fact", fact: "speed" }, screen)).toContain("447 kt");
    expect(aboutFlight({ kind: "gate" }, screen)).toContain("no gate or terminal");
  });
});

it("reads the questions on its own buttons", () => {
  for (const french of [false, true]) {
    const t = jetText(french);
    expect(readSky(t("surprise"))).toEqual({ kind: "surprise" });
    expect(readSky(t("summaryAsk"))).toEqual({ kind: "summary", world: false });
    expect(readSky(t("storyAsk"))).toEqual({ kind: "story" });
  }
});
