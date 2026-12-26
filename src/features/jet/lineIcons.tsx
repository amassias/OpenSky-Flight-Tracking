import type { ReactNode } from "react";

const paths = {
  plus: <path d="M12 5v14M5 12h14" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  go: <path d="M9 5l7 7-7 7" />,
  next: <path d="M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5" />,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  weather: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>,
  height: <path d="M12 20V5M6 11l6-6 6 6" />,
  speed: <><path d="M4 17a8.5 8.5 0 1 1 16 0" /><path d="M12 14l4-4" /></>,
  place: <><path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11z" /><circle cx="12" cy="10" r="2.2" /></>,
  plane: <path d="M3 13l18-8-6 16-3.5-6.5z" />,
  chart: <path d="M4 18l5-7 4 4 7-9" />,
  trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="1" />,
  up: <path d="M12 19V5M6 11l6-6 6 6" />,
} satisfies Record<string, ReactNode>;
export type LineIconName = keyof typeof paths;

/** Thin strokes for Jet's panel: they sit next to text without weighing on it. */
export function LineIcon({ name, size = 20 }: { name: LineIconName; size?: number }) {
  return (
    <svg className="jet-line" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  );
}
