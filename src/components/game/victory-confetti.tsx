"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { motionTime } from "@/lib/animation-speed";

/**
 * Victory confetti (OPT-1176), from the Battle Effects research page's
 * victory scene: two bursts from the bottom corners, then a burst of stars
 * from the center. The winner sees it once, behind the result dialog; the
 * loser and spectators see nothing. Off under reduced motion.
 */
export const VICTORY_BURSTS = {
  sides: { particleCount: 90, spread: 70, startVelocity: 48, scalar: 0.9 },
  left: { origin: { x: 0.2, y: 0.95 }, angle: 60 },
  right: { origin: { x: 0.8, y: 0.95 }, angle: 120 },
  starsAfterMs: 380,
  stars: {
    particleCount: 60,
    spread: 360,
    startVelocity: 28,
    origin: { x: 0.5, y: 0.45 },
    scalar: 1.2,
    shapes: ["star"] as ["star"],
  },
} as const;

const COLOR_VARS = [1, 2, 3, 4].map((i) => `--gb-fx-confetti-${i}`);

export function VictoryConfetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reducedMotion) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let reset: (() => void) | null = null;
    void import("canvas-confetti").then(({ default: confetti }) => {
      if (cancelled) return;
      const fire = confetti.create(canvas, {
        resize: true,
        // One canvas, one owner: a worker would take the canvas for good.
        useWorker: false,
        disableForReducedMotion: true,
      });
      reset = () => fire.reset();
      const style = getComputedStyle(document.documentElement);
      const colors = COLOR_VARS.map((name) => style.getPropertyValue(name).trim());
      const { sides, left, right, stars } = VICTORY_BURSTS;
      void fire({ ...sides, ...left, colors });
      void fire({ ...sides, ...right, colors });
      timer = setTimeout(() => {
        void fire({ ...stars, colors });
      }, motionTime(VICTORY_BURSTS.starsAfterMs));
    });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      reset?.();
    };
  }, [reducedMotion]);

  if (reducedMotion) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="victory-confetti"
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
    />
  );
}
