import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import JetPanel from "../../../src/features/jet/JetPanel";
import { NO_FILTERS } from "../../../src/features/map/mapFilters";
import type { Flight } from "../../../src/shared/types";

/*
 * Types each question of oracle.py into the real panel, over a frozen world, with two different screens.
 * JET_WORLD: frozen directory, JET_CASES: questions, JET_OUT: journal, JET_CATALOGUE: a local backend for the
 * airport search, JET_SHARD: "1/4". The online model does not answer: a question that reaches it is "model".
 * JET_MODEL: a Worker to ask for real, at most JET_MODEL_CAP times (30), each question once; replies are kept
 * in JET_MODEL_LOG.
 */
const { JET_WORLD: dir, JET_CASES: file, JET_OUT: out, JET_CATALOGUE: catalogue, JET_SHARD: shard = "1/1", JET_MODEL: worker, JET_MODEL_CAP: cap = "30", JET_MODEL_LOG: log } = process.env;
interface Right { count?: number; upTo?: number; first?: string | null; anyOf?: string[] }
interface Case { id: number; q: string; want: Record<string, unknown>; right: Right; then?: string; thenRight?: Right; outage?: boolean }

const read = (name: string) => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8"));
const [part, parts] = shard.split("/").map(Number);
const cases: Case[] = readFileSync(file!, "utf8").trim().split("\n").map((line) => JSON.parse(line)).filter((_, i) => i % parts === part - 1);
const snapshot = read("snapshot"), routes = read("routes"), airports = read("airports"), types = read("types");
const at = Object.fromEntries((snapshot.fields as string[]).map((name, i) => [name, i]));
const real = fetch;
let paid = 0, outage = false;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const replies = new Map<string, unknown>(worker && existsSync(log!) ? readFileSync(log!, "utf8").trim().split("\n").filter(Boolean).map((line) => { const { key, reply } = JSON.parse(line); return [key, reply]; }) : []);
async function askForReal(asked: { question: string }) {
  const body = { ...asked, stream: undefined };
  const key = body.question;
  if (!replies.has(key)) {
    if (replies.size >= Number(cap)) return json({ answer: "[[over the cap]]" });
    const response = await real(worker!, { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:5173", "x-model": process.env.JET_MODEL_NAME ?? "" }, body: JSON.stringify(body) });
    const data = await response.json();
    const reply = "log" in data ? data.reply : data;
    replies.set(key, reply);
    appendFileSync(log!, JSON.stringify({ key, reply, raw: data.log }) + "\n");
  }
  return json(replies.get(key));
}

async function serve(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input instanceof Request ? input.url : input), "http://localhost");
  const now = Math.floor(Date.now() / 1000);
  if (url.hostname.endsWith("workers.dev")) return worker ? askForReal(JSON.parse(String(init!.body))) : json({ answer: "[[asked the model]]" });
  switch (url.pathname) {
    case "/api/search-airports": return json(await (await real(catalogue + url.pathname + url.search)).json());
    case "/api/map-airports": return json(airports);
    case "/api/global-snapshot": return json({ ...snapshot, time: now - 60 });
    case "/api/global-routes": return outage ? json({ error: "down" }, 503) : json({ ...routes, time: now - 60 });
    case "/api/aircraft-by-type": {
      const asked = new Set(url.searchParams.get("types")!.split(","));
      return json({ aircraft: Object.fromEntries(Object.entries(types).filter(([, type]) => [...asked].some((term) => (type as string).startsWith(term)))) });
    }
    case "/api/callsign-lookup": {
      const row = snapshot.aircraft.find((item: unknown[]) => String(item[at.callsign]).trim() === url.searchParams.get("callsign"));
      const aircraft = row && { ...Object.fromEntries(Object.entries(at).map(([name, i]) => [name, row[i]])), on_ground: false, time_position: now, last_contact: now };
      return json({ success: true, found: !!aircraft, aircraft: aircraft ?? null });
    }
    case "/api/airport-schedule": return paid++, json({ available: false, flights: [] });
    default: return json({ error: "not in this bench" }, 503);
  }
}

/** What is on the map: the aircraft around Paris, or around Sydney. */
const screenAt = (lat: number, lon: number): Flight[] => snapshot.aircraft
  .filter((row: number[]) => Math.abs(row[at.latitude] - lat) < 2 && Math.abs(row[at.longitude] - lon) < 3 && !row[at.on_ground]).slice(0, 60)
  .map((row: unknown[]) => ({ ...Object.fromEntries(Object.entries(at).map(([name, i]) => [name, row[i]])), on_ground: false, time_position: Date.now() / 1000 }));

async function ask(question: string) {
  const box = screen.getByRole("textbox");
  await vi.waitFor(() => expect(box).toBeEnabled(), { timeout: 5000 });
  const spent = paid;
  const before = document.querySelectorAll(".jet-answer article").length;
  fireEvent.change(box, { target: { value: question } });
  fireEvent.submit(box.closest("form")!);
  const answered = await vi.waitFor(() => {
    const all = document.querySelectorAll(".jet-answer article");
    if (all.length <= before || all[all.length - 1].querySelector(".jet-thinking, .jet-stream")) throw new Error("waiting");
    return all[all.length - 1].textContent!;
  }, { timeout: worker ? 40_000 : 12_000, interval: 15 }).catch(() => "[no answer]");
  return { text: answered.replace(question, "").trim(), paid: paid - spent };
}

const NONE = /not receiving any|ne reçois aucun|no matching|aucun vol correspondant|can.t find|ne trouve pas/i;
function judge(text: string, right: Right, down?: boolean) {
  if (down) return NONE.test(text) && !/world(?:wide)? (?:data|traffic|reading)|mondia/i.test(text) ? "wrong" : "right";
  if (right.anyOf) return right.anyOf.some((sign) => text.includes(sign)) ? "right" : "wrong";
  if ("first" in right) return right.first ? (text.split(/\)[,.]/)[0].includes(right.first) ? "right" : "wrong") : NONE.test(text) ? "right" : "wrong";
  const said = NONE.test(text) ? 0 : Number(text.match(/(?:I found|trouve|Out of|Sur|out of|parmi)\s(?:un|one|([\d\s,.  ]+))/i)?.[1]?.replace(/\D/g, "") || (/(?:I found one|trouve un)\b/i.test(text) ? 1 : NaN));
  if (Number.isNaN(said)) return "wrong";
  // One border drawn differently or one airline under two codes is not an error of reading.
  if (right.upTo && said >= right.count! && said <= right.upTo) return "right";
  return Math.abs(said - right.count!) <= Math.max(2, right.count! * 0.05) ? "right" : right.count && !said ? "false none" : "wrong";
}

it("answers about the world, whatever is on the screen", async () => {
  vi.stubGlobal("fetch", serve);
  for (const item of cases) {
    const told: string[] = [];
    const rows: object[] = [];
    for (const place of [[48.9, 2.5], [-33.9, 151.2]] as [number, number][]) {
      localStorage.clear();
      outage = !!item.outage;
      const mounted = render(<QueryClientProvider client={new QueryClient()}>
        <JetPanel available replaying={false} viewKey="" flight={null} traffic={screenAt(...place)} filters={NO_FILTERS}
          setFilters={() => {}} openFlight={() => {}} openAirport={() => {}} menu={() => {}} />
      </QueryClientProvider>);
      // Each case is a conversation of its own.
      await vi.waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
      fireEvent.click(screen.getByRole("button", { name: /New conversation|Nouvelle conversation/ }));
      const first = await ask(item.q);
      const turns = [{ ...first, q: item.q, right: item.right }];
      if (item.then) turns.push({ ...(await ask(item.then)), q: item.then, right: item.thenRight! });
      told.push(turns.map(({ text }) => text).join(" / "));
      rows.push(...turns.map((turn) => ({ id: item.id, q: turn.q, screen: place[0] > 0 ? "Paris" : "Sydney", verdict: turn.text.includes("[[asked") ? "model" : judge(turn.text, turn.right, item.outage), right: turn.right, paid: turn.paid, said: turn.text.slice(0, 260) })));
      mounted.unmount();
      cleanup();
    }
    const same = told[0] === told[1];
    appendFileSync(out!, rows.map((row) => JSON.stringify({ ...row, same }) + "\n").join(""));
  }
});
