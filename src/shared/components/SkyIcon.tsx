import { SKY_SHAPES, type SkyKind } from "../sky";

export function SkyIcon({ kind, size = 28 }: { kind: SkyKind; size?: number }) {
  return (
    <svg className="sky-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false" strokeLinecap="round" strokeLinejoin="round">
      {SKY_SHAPES[kind].map(({ d, color, line }) => <path key={d} d={d} fill={line ? "none" : color} stroke={line ? color : "none"} strokeWidth={line} />)}
    </svg>
  );
}
