"use client";

import { useCallback } from "react";
import type { PointerEvent } from "react";
import { useMotionValue, useSpring } from "motion/react";

/** Max pointer-tilt deflection in degrees (OPT-275). Cut from 12° to 4° on
 *  2026-11-24: a slight lean toward the cursor, not a swing. */
const TILT_MAX_DEG = 4;

/** Spring for the pointer-driven tilt motion values. Gentle enough that a
 *  fast flick reads as a smooth lean, stiff enough that leaving the card
 *  snaps back promptly. */
const TILT_SPRING = { stiffness: 220, damping: 22, mass: 0.6 } as const;

/**
 * A card leaning toward the pointer, shared by the board's cards and the card
 * tiles. Raw motion values track the pointer directly; a spring smooths them
 * into `rotateX`/`rotateY`, and also owns the ease back to flat on `reset`.
 */
export function usePointerTilt(enabled: boolean) {
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rotateX = useSpring(rawX, TILT_SPRING);
  const rotateY = useSpring(rawY, TILT_SPRING);

  const follow = useCallback(
    (event: PointerEvent, element: Element | null) => {
      if (!enabled || !element) return;
      const rect = element.getBoundingClientRect();
      const dx = (event.clientX - rect.left) / rect.width - 0.5; // -0.5..0.5
      const dy = (event.clientY - rect.top) / rect.height - 0.5;
      // dy<0 (pointer above center) → rotateX<0 → top of card leans toward
      // the viewer. dx>0 (pointer right) → rotateY<0 → right edge toward
      // viewer. In CSS left-handed 3D space, negative angles on these axes
      // produce the "follow-pointer" Balatro tilt.
      rawX.set(dy * 2 * TILT_MAX_DEG);
      rawY.set(-dx * 2 * TILT_MAX_DEG);
    },
    [enabled, rawX, rawY]
  );

  const reset = useCallback(() => {
    rawX.set(0);
    rawY.set(0);
  }, [rawX, rawY]);

  return { rotateX, rotateY, follow, reset };
}
