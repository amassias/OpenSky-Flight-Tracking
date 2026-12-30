import { describe, expect, it } from "vitest";
import { fromAsk, oneTypo, plainly, sameWord, withPlace } from "./understand";

describe("plainly", () => {
  it.each([
    ["open up chales de gaulles airport", "open chales de gaulles airport"],
    ["Hey Jet, can you pull up JFK airport?", "open JFK airport?"],
    ["take me to Lyon airport", "open Lyon airport"],
    ["i want to go to nice airport", "open nice airport"],
    ["show me the nice airport", "open the nice airport"],
    ["emmène-moi à l’aéroport de Nice", "ouvre l'aéroport de Nice"],
    ["tu peux ouvrir CDG", "ouvre CDG"],
    ["je veux aller à Orly", "ouvre Orly"],
    ["find the closset airpot", "find the closest airport"],
    ["can u open the nice airport pls", "open the nice airport"],
    ["i wanna see singapore airport", "open singapore airport"],
    ["wether in Nice", "weather in Nice"],
  ])("reads “%s” as “%s”", (typed, read) => expect(plainly(typed)).toBe(read));
  it.each(["Trouve un A380", "météo à Volos", "flights to Nice", "who are you?", "Que fait cet avion ?", "show me the A380s", "open"])("leaves “%s” alone", (typed) => expect(plainly(typed)).toBe(typed));
});

it("counts one slip as a typo, not two", () => {
  for (const typed of ["lyon", "lyom", "lyn", "lyoon", "ylon"]) expect(oneTypo(typed, "lyon")).toBe(true);
  for (const typed of ["nice", "ly", "lynoo"]) expect(oneTypo(typed, "lyon")).toBe(false);
  expect(sameWord("barcelonne", "barcelona")).toBe(true);
});

it("puts the airport chosen back in the question", () => {
  expect(withPlace("Météo à Chales de Gaulles demain", "chales de gaulles", "CDG")).toBe("Météo à CDG demain");
  expect(withPlace("ICAO code", "doha", "DOH")).toBe("airport DOH");
});

it("accepts only a short question with two to four answers from the model", () => {
  const ask = { do: "ask", question: "Which one?", options: ["Weather in Nice", "Arrivals at Nice"] };
  expect(fromAsk(ask)?.choices.map((choice) => choice.ask)).toEqual(ask.options);
  for (const wrong of [{ options: ["one"] }, { options: ["a", "a"] }, { options: ["a", 2] }, { options: "ab" }, { question: "<b>x</b>" }, { question: "" }, { do: "reset" }, { options: ["1", "2", "3", "4", "5"] }])
    expect(fromAsk({ ...ask, ...wrong })).toBeUndefined();
});
