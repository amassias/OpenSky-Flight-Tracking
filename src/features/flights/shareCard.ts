import { translate } from "../../shared/i18n";
import type { Flight, TrackPoint } from "../../shared/types";
import { formatAltitude, formatSpeed, routeLabel } from "../../shared/utils";

export interface ShareCardContent {
  title: string;
  subtitle: string;
  facts: Array<{ label: string; value: string }>;
  /** Altitudes in metres, thinned for drawing; empty when the track has none. */
  profile: number[];
  footer: string;
}

/** What the share image says, separate from how it is drawn so it can be tested. */
export function shareCardContent(flight: Flight, path: readonly TrackPoint[], observedAt: Date = new Date()): ShareCardContent {
  const altitudes = path.map((point) => point[3]).filter((value): value is number => value != null && Number.isFinite(value));
  const step = Math.max(1, Math.ceil(altitudes.length / 120));
  const subtitle = [flight.airline_name, flight.aircraft_type, flight.registration].filter(Boolean).join(", ");
  return {
    title: flight.callsign?.trim() || flight.registration || flight.icao24.toUpperCase(),
    subtitle: subtitle || routeLabel(flight),
    facts: [
      { label: translate("share.route"), value: routeLabel(flight) },
      { label: translate("share.altitude"), value: formatAltitude(flight.baro_altitude ?? flight.geo_altitude) },
      { label: translate("share.speed"), value: formatSpeed(flight.velocity) },
    ],
    profile: altitudes.filter((_, index) => index % step === 0 || index === altitudes.length - 1),
    footer: translate("share.footer", { time: observedAt.toISOString().slice(0, 16).replace("T", " ") }),
  };
}

export const SHARE_CARD_SIZE = { width: 1200, height: 630 } as const;

/** Draws the card on a canvas. No photos: their licences ask for per-image credit. */
export function drawShareCard(canvas: HTMLCanvasElement, content: ShareCardContent) {
  const { width, height } = SHARE_CARD_SIZE;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");
  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#0d1520");
  gradient.addColorStop(1, "#16263a");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.fillStyle = "#ffffff";
  context.font = "700 88px system-ui, sans-serif";
  context.fillText(content.title, 64, 150);
  context.fillStyle = "#9db2c8";
  context.font = "400 34px system-ui, sans-serif";
  context.fillText(content.subtitle.slice(0, 60), 64, 205);

  content.facts.forEach((fact, index) => {
    const x = 64 + index * 370;
    context.fillStyle = "#6f8aa6";
    context.font = "500 24px system-ui, sans-serif";
    context.fillText(fact.label.toUpperCase(), x, 290);
    context.fillStyle = "#ffffff";
    context.font = "600 40px system-ui, sans-serif";
    context.fillText(fact.value.slice(0, 18), x, 340);
  });

  if (content.profile.length > 1) {
    const top = 390, bottom = 560, left = 64, right = width - 64;
    const max = Math.max(1000, ...content.profile);
    context.beginPath();
    content.profile.forEach((altitude, index) => {
      const x = left + (index / (content.profile.length - 1)) * (right - left);
      const y = bottom - (altitude / max) * (bottom - top);
      if (index) context.lineTo(x, y); else context.moveTo(x, y);
    });
    context.strokeStyle = "#4aa3ff";
    context.lineWidth = 5;
    context.lineJoin = "round";
    context.stroke();
    context.fillStyle = "#6f8aa6";
    context.font = "400 22px system-ui, sans-serif";
    context.fillText(translate("share.profile"), left, top - 12);
  }

  context.fillStyle = "#6f8aa6";
  context.font = "400 22px system-ui, sans-serif";
  context.fillText(content.footer.slice(0, 110), 64, height - 32);
}

export function shareCardBlob(content: ShareCardContent): Promise<Blob> {
  const canvas = document.createElement("canvas");
  drawShareCard(canvas, content);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not create the image"))), "image/png"));
}
