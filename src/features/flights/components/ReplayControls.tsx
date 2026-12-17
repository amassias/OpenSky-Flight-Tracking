import { useEffect, useMemo, useRef } from "react";
import type { TrackPoint } from "../../../shared/types";
import { useT } from "../../../shared/i18n";
import { formatAltitude } from "../../../shared/utils";
import { useUnits } from "../../../shared/units";
import { REPLAY_SPEEDS, getReplay, replayBounds, replayPoints, sampleReplay, setReplayPlaying, setReplaySpeed, setReplayTime, startReplay, stopReplay, useReplay, type ReplaySpeed } from "../replay";

const utcTime = (seconds: number) => new Date(seconds * 1000).toISOString().slice(11, 19);

/** Plays the recorded trace back on the map: play or pause, speed, and a slider through the recording. */
export function ReplayControls({ path, icao24, initialTime, onShare }: { path: TrackPoint[]; icao24: string; initialTime?: number; onShare?: (start: number, instant: number) => void }) {
  useUnits();
  const t = useT();
  const replay = useReplay();
  const points = useMemo(() => replayPoints(path), [path]);
  const bounds = useMemo(() => replayBounds(points), [points]);
  const end = bounds?.end ?? 0;
  const restored = useRef(false);

  // Another aircraft, or leaving the panel, ends the replay.
  useEffect(() => () => {
    restored.current = false;
    stopReplay();
  }, [icao24]);

  useEffect(() => {
    if (restored.current || initialTime == null || !bounds) return;
    restored.current = true;
    startReplay(Math.max(bounds.start, Math.min(initialTime, bounds.end)), false);
  }, [bounds, initialTime]);

  useEffect(() => {
    if (!replay.active || !replay.playing || !bounds) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // Read the clock from the store: a scrub or a speed change may have moved it since the last frame.
      const current = getReplay();
      const next = Math.min(end, current.time + ((now - last) / 1000) * current.speed);
      last = now;
      setReplayTime(next);
      if (next >= end) { setReplayPlaying(false); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [replay.active, replay.playing, bounds, end]);

  if (!bounds) return null;
  const time = replay.active ? replay.time : end;
  const sample = sampleReplay(points, time);
  const atEnd = time >= end;
  const playing = replay.active && replay.playing;
  return (
    <div className={`replay-controls ${replay.active ? "active" : ""}`} role="group" aria-label={t("replay.group")}>
      <input type="range" aria-label={t("replay.position")} min={bounds.start} max={end} step={1} value={Math.round(time)}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (replay.active) { setReplayPlaying(false); setReplayTime(next); } else startReplay(next, false);
        }} />
      <div className="replay-row">
        <button type="button" className="text-button" onClick={() => {
          if (!replay.active) startReplay(bounds.start);
          else if (atEnd) { setReplayTime(bounds.start); setReplayPlaying(true); }
          else setReplayPlaying(!replay.playing);
        }}>{playing && !atEnd ? t("replay.pause") : t("replay.play")}</button>
        <label className="replay-speed">
          <span>{t("replay.speed")}</span>
          <select value={replay.speed} onChange={(event) => setReplaySpeed(Number(event.target.value) as ReplaySpeed)}>
            {REPLAY_SPEEDS.map((speed) => <option key={speed} value={speed}>×{speed}</option>)}
          </select>
        </label>
        {replay.active && onShare && <button type="button" className="text-button" onClick={() => onShare(bounds.start, getReplay().time)}>{t("replay.shareInstant")}</button>}
        {replay.active && <button type="button" className="text-button" onClick={stopReplay}>{t("replay.stop")}</button>}
      </div>
      <p className="replay-readout mono" role="status">
        {utcTime(time)} UTC, {sample?.onGround ? t("list.onGround") : sample?.altitude != null ? formatAltitude(sample.altitude) : "—"}
        {sample?.inGap && <span className="replay-gap">, {t("replay.gap")}</span>}
      </p>
    </div>
  );
}
