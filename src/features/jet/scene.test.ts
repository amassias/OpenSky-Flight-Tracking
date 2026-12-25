import { expect, it } from "vitest";
import { pickScene, topicScene } from "./scene";

const calm = { acting: null, typing: false, asleep: false, idle: false, settled: "hello" as const };

it("shows what Jet is doing before anything else", () => {
  expect(pickScene(calm)).toBe("hello");
  expect(pickScene({ ...calm, typing: true })).toBe("listen");
  expect(pickScene({ ...calm, typing: true, acting: "search" })).toBe("search");
  expect(pickScene({ ...calm, asleep: true })).toBe("sleep");
  expect(pickScene({ ...calm, asleep: true, settled: "landing" })).toBe("landing");
  expect(pickScene({ ...calm, asleep: true, typing: true })).toBe("listen");
  expect(pickScene({ ...calm, idle: true })).toBe("coffee");
  expect(pickScene({ ...calm, idle: true, asleep: true })).toBe("sleep");
});

it("picks a scene from what was asked", () => {
  expect(topicScene("Il atterrit quand ?")).toBe("landing");
  expect(topicScene("When does it land?")).toBe("landing");
  expect(topicScene("Il pleut où ? Radar de pluie")).toBe("weather");
  expect(topicScene("Quelle est la météo")).toBe("weather");
  expect(topicScene("vitesse")).toBe("rest");
});
