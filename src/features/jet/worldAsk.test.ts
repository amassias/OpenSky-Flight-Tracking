import { expect, it } from "vitest";
import { readWorldAsk } from "./worldAsk";

it.each([
  ["find a flight new york to paris", { from: "new york", to: "paris" }, true],
  ["find a flight from paris to new york", { from: "paris", to: "new york" }],
  ["vols au départ d'Amsterdam", { from: "amsterdam" }],
  ["avons qui partent de beirut", { from: "beirut" }],
  ["is there a plane flying from tokyo to paris right now", { from: "tokyo", to: "paris" }],
  ["paris → new york", { from: "paris", to: "new york" }, true],
  ["CDG-JFK", { from: "cdg", to: "jfk" }, true],
  ["delta jfk to cdg", { airline: "Delta Air Lines", from: "jfk", to: "cdg" }, true],
  ["vols de nice à paris", { from: "nice", to: "paris" }],
  ["trouve un vol de New York à Paris", { from: "new york", to: "paris" }],
  ["air france vers new york", { airline: "Air France", to: "new york" }],
  ["any lufthansa flying to america", { airline: "Lufthansa", to: "america" }],
  ["flights between spain and morocco", { from: "spain", to: "morocco", either: true }],
  ["quels avions vont à marrakech", { to: "marrakech" }],
  ["show me flights from madrid", { from: "madrid" }],
  ["what's landing at heathrow", { to: "heathrow" }],
  ["combien de vols vers New York en ce moment ?", { to: "new york" }],
  ["any cargo planes to hong kong", { cargo: true, to: "hong kong" }],
  ["any private jets flying to nice", { privateJet: true, to: "nice" }],
  ["planes over japan right now", { over: "japan" }],
  ["avions au dessus de l'espagne", { over: "espagne" }],
  ["how many planes over the atlantic", { over: "atlantic" }],
  ["combien d'avions survolent la France", { over: "france" }],
  ["how many flights in the air in italy", { over: "italy" }],
  ["military aircraft over ukraine", { military: true, over: "ukraine" }],
  ["trouve un vol transatlantique", { from: "europe", to: "north america", either: true }],
  ["what is the longest flight in the air", { sort: "longest" }],
  ["quel est le vol le plus long en ce moment", { sort: "longest" }],
  ["where is emirates flying", { airline: "Emirates", top: "destinations" }],
  ["où vont les avions d'Air France", { airline: "Air France", top: "destinations" }],
  ["quelles compagnies volent le plus en ce moment", { top: "airlines" }],
  ["which airlines fly to tokyo", { top: "airlines", to: "tokyo" }],
  ["which airport is busiest right now", { top: "airports" }],
  ["quels sont les aéroports les plus fréquentés en ce moment", { top: "airports" }],
  ["prochain vol pour tokyo depuis paris", { from: "paris", to: "tokyo", next: true }],
  ["qantas flights in the air", { airline: "Qantas", world: true }],
  ["combien d'a380 emirates volent", { airline: "Emirates", world: true }],
] as [string, object, boolean?][])("reads “%s”", (question, wanted, guess) => {
  const ask = readWorldAsk(question, []);
  expect(ask?.criteria).toMatchObject(wanted);
  expect(!!ask?.guess).toBe(!!guess);
});
it("reads an arrow with two heads as both ways", () => expect(readWorldAsk("Paris ↔ Tokyo", [])?.criteria).toEqual({ from: "paris", to: "tokyo", either: true, mode: "find" }));
it("reads two places without a word between them", () => expect(readWorldAsk("vol paris new york", [])).toMatchObject({ pair: "paris new york", guess: true }));

it.each([
  "ouvre Nice", "weather in new york", "avions au-dessus de moi", "quel avion est au-dessus de ma tête", "how long is the flight from London to Dubai",
  "prochain départ de Paris", "combien d'A380 a Emirates ?", "quelles compagnies volent ici", "montre les avions au-dessus de 30000 pieds", "what is the longest flight in the world", "où est AF007", "pourquoi les avions volent vers le nord",
  "What is a cargo plane?", "How many flights departed from Paris today?", "combien de vols ont décollé de Paris aujourd’hui", "Show only A380s flying right now", "Affiche seulement les A380 en vol", "Ce vol va à Paris ?", "is it going to Paris?",
  "le plus gros avion", "vols vers Paris sans Air France", "explain how planes fly", "translate french to english please now",
])("leaves “%s” to the other rules", (question) => {
  const ask = readWorldAsk(question, []);
  expect(ask && !ask.guess).toBeFalsy();
});
