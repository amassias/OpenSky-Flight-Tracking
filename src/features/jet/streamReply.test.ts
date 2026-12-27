import { expect, it, vi } from "vitest";
import { readStreamReply } from "./streamReply";

function body(...chunks: string[]) {
  return new ReadableStream<Uint8Array>({ start(controller) {
    for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
    controller.close();
  } });
}
it("renders incremental text and returns only the terminal answer", async () => {
  const update = vi.fn();
  const reply = await readStreamReply(body('{"delta":"Vent ', 'variable."}\n{"answer":"Vent variable."}\n'), new AbortController().signal, update);
  expect(update).toHaveBeenCalledWith("Vent variable.");
  expect(reply).toEqual({ answer: "Vent variable." });
});
it("never saves partial text on a truncated stream", async () => {
  const update = vi.fn();
  expect(await readStreamReply(body('{"delta":"Vent"}\n'), new AbortController().signal, update)).toEqual({ reason: "incomplete" });
});
it("accepts terminal actions without exposing proposal content as text", async () => {
  const update = vi.fn();
  expect(await readStreamReply(body('{"action":{"do":"reset"}}\n'), new AbortController().signal, update)).toEqual({ action: { do: "reset" } });
  expect(update).not.toHaveBeenCalled();
});
it("does not deliver data after abort", async () => {
  const controller = new AbortController();
  controller.abort();
  const update = vi.fn();
  await expect(readStreamReply(body('{"answer":"late"}\n'), controller.signal, update)).rejects.toThrow();
  expect(update).not.toHaveBeenCalled();
});

it("reports an exhausted quota even behind HTTP 200 without retrying",async()=>{
  const { askModel, quotaExhausted } = await import("./askModel");
  const fetcher = vi.fn(async()=>new Response('{"reason":"quota"}\n',{headers:{"Content-Type":"application/x-ndjson"}}));
  vi.stubGlobal("fetch",fetcher);
  try {
    for(let i=0;i<2;i++) await askModel("Test",{},[],new AbortController().signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(quotaExhausted()).toBe(true);
  } finally { vi.unstubAllGlobals(); }
});
