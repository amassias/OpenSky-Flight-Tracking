import { ApiError } from "../../shared/api";
import type { DegradedReason } from "../../shared/types";
import { translate } from "../../shared/i18n";

/** Why the live feed is degraded: our server, OpenSky, or the OpenSky credit budget. */
export type LiveCause = "backend" | "provider" | "quota";

const CAUSE_KEY = { backend: "live.causeBackend", provider: "live.causeProvider", quota: "live.causeQuota" } as const;

export function causeFromError(error: unknown): LiveCause {
  if (error instanceof ApiError) {
    if (error.status === 429) return "quota";
    if (error.status === 502 || error.status === 503) return "provider";
  }
  return "backend";
}

/** Reads the cause the server names on a degraded Global snapshot. */
export function causeFromReason(reason: DegradedReason | undefined): LiveCause {
  return reason === "quota" ? "quota" : "provider";
}

/**
 * Age of the positions on the map. It counts from the absolute time of the snapshot (unix seconds):
 * a CDN may hand out an answer long after it was made, so a relative age the server wrote into the
 * body would be stale on arrival. Without a snapshot time the age counts from the moment of receipt.
 */
export function snapshotAgeSeconds({ time, receivedAt }: { time: number | null; receivedAt: number }, nowMs: number): number {
  const observedAt = time != null ? time * 1000 : receivedAt;
  return Math.max(0, (nowMs - observedAt) / 1000);
}

interface LiveStatusInput {
  count: number;
  cause: LiveCause | null;
  /** Age of the snapshot kept on the map, when known. */
  ageSeconds: number | null;
  /** Only Local feed cells answered, so far fewer aircraft than the Global snapshot. */
  reducedCoverage: boolean;
  usingGlobalContext?: boolean;
}

/** Map status line. The last snapshot stays visible and is labelled with its age. */
export function describeLiveStatus({ count, cause, ageSeconds, reducedCoverage, usingGlobalContext }: LiveStatusInput): string {
  const counted = translate("live.statusCount", { count });
  if (!cause) return counted;
  if (count === 0) return translate("live.statusDown", { cause: translate(CAUSE_KEY[cause]) });
  const parts = [counted];
  if (reducedCoverage) parts.push(translate("live.statusReduced"));
  if (ageSeconds != null) {
    const source = translate(usingGlobalContext ? "live.sourceGlobal" : reducedCoverage ? "live.sourceLocal" : "live.sourceSnapshot");
    parts.push(translate("live.statusAge", { source, seconds: Math.max(0, Math.round(ageSeconds)) }));
  }
  parts.push(translate(CAUSE_KEY[cause]));
  return parts.join(" · ");
}

/** What the empty "In view" list says: the real cause, or advice to move the map. */
export function listEmptyMessage(cause: LiveCause | null): string {
  if (!cause) return translate("live.listHint");
  return translate("live.listDown", { cause: translate(CAUSE_KEY[cause]) });
}
