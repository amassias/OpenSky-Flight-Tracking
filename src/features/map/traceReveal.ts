import { useEffect, useRef, useState } from "react";

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useTraceReveal(key: string, ready: boolean, duration: number, immediate: boolean): number {
  const [state, setState] = useState({ key: "", value: 0 });
  const revealedKey = useRef("");
  const durationRef = useRef(duration);
  durationRef.current = duration;

  useEffect(() => {
    if (!ready) return;
    if (immediate || revealedKey.current === key || prefersReducedMotion()) {
      revealedKey.current = key;
      setState({ key, value: 1 });
      return;
    }
    const start = performance.now() + 220;
    const animationDuration = durationRef.current;
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / animationDuration));
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      setState({ key, value: eased });
      if (progress === 1) revealedKey.current = key;
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [immediate, key, ready]);

  if (!ready) return 0;
  if (immediate) return 1;
  return state.key === key ? state.value : 0;
}
