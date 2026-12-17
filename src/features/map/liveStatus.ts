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

interface LiveStatusInput {
  count: number;
  cause: LiveCause | null;
  /** Only the area around the centre is current: the world view is behind. */
  reducedCoverage: boolean;
}

/** Map status line: a few words, with no ages. */
export function describeLiveStatus({ count, cause, reducedCoverage }: LiveStatusInput): string {
  const counted = translate("live.statusCount", { count });
  if (!cause) return counted;
  if (count === 0) return translate("live.statusDown", { cause: translate(CAUSE_KEY[cause]) });
  return `${counted} · ${translate(reducedCoverage ? "live.zoomIn" : "live.stalled")}`;
}

/** What the empty "In view" list says: the real cause, or advice to move the map. */
export function listEmptyMessage(cause: LiveCause | null): string {
  if (!cause) return translate("live.listHint");
  return translate("live.listDown", { cause: translate(CAUSE_KEY[cause]) });
}
