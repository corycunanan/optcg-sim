"use client";

import { useEffect, useRef } from "react";
import {
  animate,
  useMotionValue,
  useReducedMotion,
  type MotionValue,
} from "motion/react";
import { useDndMonitor } from "@dnd-kit/core";
import { motionTime } from "@/lib/animation-speed";

/**
 * The held attacker's pose while a player aims an attack (OPT-1173, the
 * Battle Effects mock): it lifts to 1.08 over 140ms and leans into its
 * sideways motion, a flat turn of up to 9deg smoothed each frame. On drop it
 * settles back to 1 and upright over 240ms while it returns to its zone.
 */
export const ATTACKER_HOLD_SCALE = 1.08;
export const ATTACKER_PICKUP_MS = 140;
export const ATTACKER_SETTLE_MS = 240;
export const ATTACKER_SETTLE_EASE = [0.3, 0.7, 0.2, 1] as const;
export const ATTACKER_MAX_TILT_DEG = 9;
const TILT_PER_PX = 0.9;
const TILT_SMOOTHING = 0.25;

/** One frame of the lean: `dx` is the pointer's sideways move since the
 *  last frame, in screen pixels. */
export function nextAttackerTilt(tilt: number, dx: number): number {
  const target = Math.max(
    -ATTACKER_MAX_TILT_DEG,
    Math.min(ATTACKER_MAX_TILT_DEG, dx * TILT_PER_PX)
  );
  return tilt + (target - tilt) * TILT_SMOOTHING;
}

export function useAttackerDragPose(active: boolean): {
  scale: MotionValue<number>;
  rotate: MotionValue<number>;
  reducedMotion: boolean;
} {
  const reducedMotion = !!useReducedMotion();
  const scale = useMotionValue(1);
  const rotate = useMotionValue(0);
  const pointerXRef = useRef(0);

  useDndMonitor({
    onDragStart() {
      pointerXRef.current = 0;
    },
    onDragMove(event) {
      pointerXRef.current = event.delta.x;
    },
  });

  useEffect(() => {
    if (!active || reducedMotion) return;
    scale.set(1);
    rotate.set(0);
    const lift = animate(scale, ATTACKER_HOLD_SCALE, {
      duration: motionTime(ATTACKER_PICKUP_MS) / 1000,
      ease: "easeOut",
    });
    let lastX = pointerXRef.current;
    let tilt = 0;
    let frame = requestAnimationFrame(function step() {
      const x = pointerXRef.current;
      tilt = nextAttackerTilt(tilt, x - lastX);
      lastX = x;
      rotate.set(tilt);
      frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      lift.stop();
      const settle = {
        duration: motionTime(ATTACKER_SETTLE_MS) / 1000,
        ease: [...ATTACKER_SETTLE_EASE] as [number, number, number, number],
      };
      animate(scale, 1, settle);
      animate(rotate, 0, settle);
    };
  }, [active, reducedMotion, scale, rotate]);

  return { scale, rotate, reducedMotion };
}
