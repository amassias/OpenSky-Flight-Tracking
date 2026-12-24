import type { Flight } from "../../shared/types";
import { positionAge } from "../flights/flightTelemetry";
import { MAX_PROJECTION_SECONDS, projectPosition } from "./aircraftMotion";

type Glidable = Pick<Flight, "icao24" | "latitude" | "longitude" | "velocity" | "true_track" | "on_ground" | "time_position" | "last_contact">;

export interface GlideSample {
  /** [latitude, longitude] */
  position: [number, number];
  /** Degrees clockwise from north. */
  heading: number;
}

interface Glide {
  key: string;
  aircraft: Glidable;
  track: number;
  /** What was on screen minus the new estimate, in degrees, when the last fix arrived. */
  offset: [number, number];
  headingOffset: number;
  startedAt: number;
  positionSeconds: number;
  headingSeconds: number;
  turn?: { duration: number; northScale: number; eastScale: number; finalOffset: [number, number] };
  sampledAt: number;
  /** Unix seconds from which nothing moves any more. */
  heldAt: number;
}

const METRES_PER_DEGREE = 111_320;
/** An aircraft unseen for longer than this is placed directly: there is no motion to continue. */
const RESUME_SECONDS = 20;
/** A correction longer than this many seconds of flight is a different position, not drift. */
const PLAUSIBLE_CORRECTION_SECONDS = 30;
const MIN_CORRECTION_SECONDS = 2;
const MAX_CORRECTION_SECONDS = 90;
/** The correction may add or remove at most this share of the ground speed, so the aircraft never stops or backs up. */
const CORRECTION_SPEED_SHARE = 0.5;
/** Turn speed for airborne icons, in degrees per second. */
const TURN_RATE = 15;
const FORGET_SECONDS = 120;

let motionQuery: MediaQueryList | undefined;
const motionIsReduced = () => (motionQuery ??= window.matchMedia?.("(prefers-reduced-motion: reduce)"))?.matches ?? false;

const wrapLongitude = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** Signed degrees from one heading to another by the short way. */
export function turnBetween(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

/** 1 to 0 with no speed at either end; its steepest slope is 1.5 / duration. */
function remaining(elapsed: number, duration: number): number {
  const t = Math.min(Math.max(elapsed / duration, 0), 1);
  return 1 - t * t * (3 - 2 * t);
}

const radians = (degrees: number) => degrees * Math.PI / 180;
const degrees = (angle: number) => angle * 180 / Math.PI;

/** Difference between the path around the turn and the new straight projection. */
function turnOffset(track: number, fromOffset: number, elapsed: number, duration: number): [number, number] {
  const end = radians(track);
  const start = radians(track + fromOffset);
  const rate = radians(-fromOffset) / duration;
  const angle = start + rate * elapsed;
  return [
    (Math.sin(angle) - Math.sin(start)) / rate - Math.cos(end) * elapsed,
    (Math.cos(start) - Math.cos(angle)) / rate - Math.sin(end) * elapsed,
  ];
}

function metresBetween(from: [number, number], to: [number, number]): [number, number] {
  return [(to[0] - from[0]) * METRES_PER_DEGREE, wrapLongitude(to[1] - from[1]) * METRES_PER_DEGREE * Math.cos((from[0] * Math.PI) / 180)];
}

/**
 * Where each aircraft is drawn and where its nose points. The aircraft always
 * flies at its reported speed; a new fix only adds a correction that fades out
 * slowly enough never to stop it or push it backwards. The dense layer, the
 * detailed markers and the trace share one instance, so they agree.
 */
export class AircraftGlide {
  private glides = new Map<string, Glide>();
  private sweptAt = 0;

  /** With reduced motion each fix is applied at once, without the correction. */
  constructor(private readonly reducedMotion: () => boolean = motionIsReduced) {}

  sample(aircraft: Glidable, now: number): GlideSample | null {
    const target = projectPosition(aircraft, now);
    if (!target) return null;
    this.sweep(now);
    const key = `${aircraft.latitude}:${aircraft.longitude}:${aircraft.time_position}:${aircraft.true_track}:${aircraft.velocity}:${aircraft.on_ground}`;
    let glide = this.glides.get(aircraft.icao24);
    if (!glide || glide.key !== key) {
      glide = this.next(glide, aircraft, key, target, now);
      this.glides.set(aircraft.icao24, glide);
    }
    glide.sampledAt = now;
    return this.at(glide, target, now);
  }

  private at(glide: Glide, target: [number, number], now: number): GlideSample {
    // Once the estimate stops at its age limit the correction stops too: it would slide a still aircraft backwards.
    const elapsed = Math.min(now, glide.heldAt) - glide.startedAt;
    const arc = glide.turn;
    if (arc && elapsed < arc.duration) {
      const [north, east] = turnOffset(glide.track, glide.headingOffset, Math.max(0, elapsed), arc.duration);
      return {
        position: [target[0] + glide.offset[0] + north * arc.northScale, wrapLongitude(target[1] + glide.offset[1] + east * arc.eastScale)],
        heading: (glide.track + glide.headingOffset * (1 - Math.max(0, elapsed) / arc.duration) + 360) % 360,
      };
    }

    const correctionElapsed = elapsed - (arc?.duration ?? 0);
    const shift = remaining(correctionElapsed, glide.positionSeconds);
    const offset = arc?.finalOffset ?? glide.offset;
    let heading = glide.track + (arc ? 0 : glide.headingOffset * remaining(elapsed, glide.headingSeconds));
    if (arc && shift > 0) {
      // The correction also moves the marker. Point along the tangent of that path.
      const t = Math.max(0, correctionElapsed / glide.positionSeconds);
      const rate = -6 * t * (1 - t) / glide.positionSeconds;
      const north = Math.cos(radians(glide.track)) + offset[0] * rate / arc.northScale;
      const east = Math.sin(radians(glide.track)) + offset[1] * rate / arc.eastScale;
      heading = degrees(Math.atan2(east, north));
    }
    return {
      position: shift === 0 || (!offset[0] && !offset[1]) ? target
        : [target[0] + offset[0] * shift, wrapLongitude(target[1] + offset[1] * shift)],
      heading: ((heading % 360) + 360) % 360,
    };
  }

  private next(previous: Glide | undefined, aircraft: Glidable, key: string, target: [number, number], now: number): Glide {
    const reported = aircraft.true_track;
    const age = aircraft.on_ground ? null : positionAge(aircraft, now);
    const left = age == null ? 0 : MAX_PROJECTION_SECONDS - age;
    const placed: Glide = {
      heldAt: left > 0 ? now + left : Infinity,
      key, aircraft, track: reported != null && Number.isFinite(reported) ? reported : previous?.track ?? 0,
      offset: [0, 0], headingOffset: 0, startedAt: now, positionSeconds: 1, headingSeconds: 1, sampledAt: now,
    };
    if (!previous || now - previous.sampledAt > RESUME_SECONDS) return placed;

    if (previous.aircraft.true_track == null && reported == null) {
      const [north, east] = metresBetween([previous.aircraft.latitude!, previous.aircraft.longitude!], [aircraft.latitude!, aircraft.longitude!]);
      if (Math.hypot(north, east) > 50) placed.track = (Math.atan2(east, north) * 180) / Math.PI;
    }
    if (this.reducedMotion()) return placed;
    const shown = this.at(previous, projectPosition(previous.aircraft, now)!, now);
    placed.headingOffset = turnBetween(placed.track, shown.heading);
    placed.headingSeconds = Math.max(1, (1.5 * Math.abs(placed.headingOffset)) / TURN_RATE);

    const [north, east] = metresBetween(target, shown.position);
    let distance = Math.hypot(north, east);
    const speed = Math.max(aircraft.velocity ?? 0, 15);
    if (distance > speed * PLAUSIBLE_CORRECTION_SECONDS) return { ...placed, headingOffset: 0 };
    placed.offset = [shown.position[0] - target[0], wrapLongitude(shown.position[1] - target[1])];
    if (left > 0 && reported != null && aircraft.velocity != null && Number.isFinite(aircraft.velocity) && aircraft.velocity > 5 && Math.abs(placed.headingOffset) >= 1) {
      const duration = Math.abs(placed.headingOffset) / TURN_RATE;
      const northScale = aircraft.velocity / METRES_PER_DEGREE;
      const eastScale = northScale / Math.max(0.01, Math.cos(radians(target[0])));
      const [turnNorth, turnEast] = turnOffset(placed.track, placed.headingOffset, duration, duration);
      const finalOffset: [number, number] = [placed.offset[0] + turnNorth * northScale, placed.offset[1] + turnEast * eastScale];
      placed.turn = { duration, northScale, eastScale, finalOffset };
      distance = Math.hypot(finalOffset[0] / northScale, finalOffset[1] / eastScale) * aircraft.velocity;
    }
    placed.positionSeconds = Math.min(MAX_CORRECTION_SECONDS, Math.max(MIN_CORRECTION_SECONDS, (1.5 * distance) / (speed * CORRECTION_SPEED_SHARE)));
    return placed;
  }

  private sweep(now: number) {
    if (now - this.sweptAt < FORGET_SECONDS) return;
    this.sweptAt = now;
    for (const [id, glide] of this.glides) if (now - glide.sampledAt > FORGET_SECONDS) this.glides.delete(id);
  }
}

/** The one instance the map draws from. */
export const aircraftGlide = new AircraftGlide();
