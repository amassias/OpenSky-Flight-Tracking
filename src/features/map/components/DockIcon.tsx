import { useRef, type ReactNode } from "react";
import { motion, useReducedMotion, useSpring, useTransform, type MotionValue } from "motion/react";
import { THUMB_SPRING } from "../../../shared/springs";
import { dockScale } from "../dockScale";

/** An icon of the bottom bar that grows as the mouse comes near. */
export function DockIcon({ pointerX, children }: { pointerX: MotionValue<number>; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();
  const target = useTransform(pointerX, x => {
    if (!Number.isFinite(x) || !box.current) return 1;
    const { left, width } = box.current.getBoundingClientRect();
    return dockScale(x - (left + width / 2));
  });
  const scale = useSpring(target, THUMB_SPRING);
  return <motion.i ref={box} className="dock-icon" style={reducedMotion ? undefined : { scale }}>{children}</motion.i>;
}
