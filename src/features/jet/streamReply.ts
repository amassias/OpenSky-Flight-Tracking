/** The Worker sends a complete terminal answer/proposal. Deltas are display-only. */
type Frame = { delta?: string; answer?: string; action?: object; reason?: string };

export async function readStreamReply(body: ReadableStream<Uint8Array>, signal: AbortSignal, update?: (text: string) => void): Promise<Frame> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "", text = "";
  const abort = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) return { reason: "incomplete" };
      pending += decoder.decode(value, { stream: true });
      if (pending.length > 32_000) throw Error("Oversized response");
      let end: number;
      while ((end = pending.indexOf("\n")) !== -1) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 1);
        if (!line.trim()) continue;
        const frame: Frame = JSON.parse(line);
        if (typeof frame.delta === "string") {
          text += frame.delta;
          if (text.length > 12_000) throw Error("Oversized answer");
          update?.(text);
        } else if (typeof frame.answer === "string" || (frame.action && typeof frame.action === "object") || typeof frame.reason === "string") {
          return frame;
        }
      }
    }
  } finally {
    signal.removeEventListener("abort", abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
