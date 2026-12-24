import type { CSSProperties } from "react";

interface Track { min: number; max: number; step: number }
const share = (value: number, { min, max }: Track) => max > min ? ((value - min) / (max - min)) * 100 : 0;

interface SliderProps extends Track { label: string; value: number; valueText?: string; onChange: (value: number) => void }

/** One value on a thin track, filled up to the handle. */
export function Slider({ label, value, valueText, onChange, ...track }: SliderProps) {
  return (
    <span className="slider" style={{ "--from": "0%", "--to": `${share(value, track)}%` } as CSSProperties}>
      <input type="range" aria-label={label} aria-valuetext={valueText} {...track} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </span>
  );
}

interface RangeSliderProps extends Track { labels: [low: string, high: string]; value: [low: number, high: number]; format: (value: number) => string; onChange: (value: [low: number, high: number]) => void }

/** Two handles on one track. They meet but never cross. */
export function RangeSlider({ labels, value: [low, high], format, onChange, ...track }: RangeSliderProps) {
  return (
    <span className="slider slider-range" style={{ "--from": `${share(low, track)}%`, "--to": `${share(high, track)}%` } as CSSProperties}>
      {/* With both handles at the far end only the low one can move, so it goes on top. */}
      <input type="range" aria-label={labels[0]} aria-valuetext={format(low)} {...track} value={low} style={low > (track.min + track.max) / 2 ? { zIndex: 2 } : undefined}
        onChange={(event) => onChange([Math.min(Number(event.target.value), high), high])} />
      <input type="range" aria-label={labels[1]} aria-valuetext={format(high)} {...track} value={high} onChange={(event) => onChange([low, Math.max(Number(event.target.value), low)])} />
    </span>
  );
}
