import { useState } from "react";
import { changedPart } from "../changedPart";
import { canAnimate } from "../reducedMotion";

interface LiveValueProps {
  text: string;
  /** The figure behind the text: what changed arrives from below when it rises, from above when it falls. */
  value?: number | null;
}

/**
 * A figure that is refreshed in place. Only the characters that changed move, and the text is
 * always the real reading: nothing counts through values that were never observed.
 */
export function LiveValue({ text, value = null }: LiveValueProps) {
  const [shown, setShown] = useState<{ text: string; value: number | null; change: { start: number; end: number } | null; falling: boolean }>({ text, value, change: null, falling: false });
  if (shown.text !== text) {
    setShown({
      text, value,
      change: canAnimate() ? changedPart(shown.text, text) : null,
      falling: value != null && shown.value != null && value < shown.value,
    });
  }
  const { change, falling } = shown;
  if (!change || change.start >= change.end) return <>{text}</>;
  return (
    <>
      {text.slice(0, change.start)}
      {/* Back to one piece of text once it has arrived, for copying and for screen readers. */}
      <i key={text} className={`live-value ${falling ? "is-falling" : ""}`} onAnimationEnd={() => setShown(current => ({ ...current, change: null }))}>{text.slice(change.start, change.end)}</i>
      {text.slice(change.end)}
    </>
  );
}
