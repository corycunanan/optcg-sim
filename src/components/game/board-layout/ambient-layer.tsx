"use client";

import React from "react";
import { useReducedMotion } from "motion/react";
import {
  AMBIENT_THEMES,
  DEFAULT_HEADING,
  FRONT_ALPHA,
  FRONT_SHARE,
  MAX_STEP_S,
  gustAt,
  particleCount,
  spawnParticle,
  stepParticle,
  type AmbientTheme,
  type Particle,
} from "@/lib/game/ambient-drift";
import { MOCK_CARD_W } from "@/lib/game/battle-fx";
import { BOARD_CARD_W } from "./constants";

/**
 * Ambient drift over the game board (OPT-1175). Two canvases fill the board:
 * the back one paints before the board's zones, so its leaves pass behind the
 * cards; the front one sits above the cards (under the prompt modals) and
 * carries the few large, blurred leaves that pass close to the camera.
 *
 * Off under reduced motion and when the player turns it off; paused while
 * the tab is hidden. Ambient drift keeps its own pace: the animation speed
 * setting does not change it.
 */
interface AmbientLayerProps {
  theme: AmbientTheme;
  boardScale: number;
  /** 0 to 100; 50 is the standard drift. */
  amount?: number;
  /** Degrees clockwise from rightward. */
  heading?: number;
  /** Multipliers; 1 is the standard drift. */
  speed?: number;
  size?: number;
  /** The share of particles in front of the cards, 0 to 1. */
  frontShare?: number;
}

const COLOR_VARS: Record<AmbientTheme, string[]> = {
  leaves: [1, 2, 3, 4, 5].map((i) => `--gb-fx-leaf-${i}`),
  petals: [1, 2, 3, 4].map((i) => `--gb-fx-petal-${i}`),
  snow: [1, 2, 3].map((i) => `--gb-fx-snow-${i}`),
  fireflies: [1, 2, 3].map((i) => `--gb-fx-firefly-${i}`),
};

export default function AmbientLayer({
  theme,
  boardScale,
  amount = 50,
  heading = DEFAULT_HEADING,
  speed = 1,
  size: sizeScale = 1,
  frontShare = FRONT_SHARE,
}: AmbientLayerProps) {
  const reducedMotion = useReducedMotion();
  const backRef = React.useRef<HTMLCanvasElement>(null);
  const frontRef = React.useRef<HTMLCanvasElement>(null);
  const scaleRef = React.useRef(boardScale);
  // Read each frame, so dragging a slider doesn't restart the drift.
  const windRef = React.useRef({ heading, speed, sizeScale });

  React.useEffect(() => {
    scaleRef.current = boardScale;
    windRef.current = { heading, speed, sizeScale };
  }, [boardScale, heading, speed, sizeScale]);

  React.useEffect(() => {
    if (reducedMotion) return;
    const back = backRef.current;
    const front = frontRef.current;
    const backCtx = back?.getContext("2d");
    const frontCtx = front?.getContext("2d");
    if (!back || !front || !backCtx || !frontCtx) return;

    const spec = AMBIENT_THEMES[theme];
    const shape = new Path2D(spec.path);
    const rootStyle = getComputedStyle(document.documentElement);
    const colors = COLOR_VARS[theme].map((name) =>
      rootStyle.getPropertyValue(name).trim()
    );
    const vein = rootStyle.getPropertyValue("--gb-fx-leaf-vein").trim();

    let w = 0;
    let h = 0;
    let particles: Particle[] = [];
    const k = () => (BOARD_CARD_W * scaleRef.current) / MOCK_CARD_W;

    const spawn = (initial: boolean) =>
      spawnParticle(w, h, initial, Math.random, {
        heading: windRef.current.heading,
        frontShare,
      });

    const resize = () => {
      const rect = back.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const firstFill = w === 0;
      w = rect.width;
      h = rect.height;
      for (const [canvas, ctx] of [
        [back, backCtx],
        [front, frontCtx],
      ] as const) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      const count = Math.round((particleCount(theme, w, h, k()) * amount) / 50);
      if (firstFill) {
        particles = Array.from({ length: count }, () => spawn(true));
      } else if (particles.length < count) {
        while (particles.length < count) particles.push(spawn(false));
      } else {
        particles.length = count;
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(back);

    let last = performance.now();
    let clock = 0;
    let frame = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(MAX_STEP_S, (now - last) / 1000);
      last = now;
      if (document.hidden || w === 0) return;
      clock += dt;
      const scale = k();
      const gust = gustAt(clock);
      backCtx.clearRect(0, 0, w, h);
      frontCtx.clearRect(0, 0, w, h);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const wind = windRef.current;
        if (
          !stepParticle(p, dt, gust, w, h, scale, {
            heading: wind.heading,
            speed: wind.speed * spec.pace,
          })
        ) {
          particles[i] = spawn(false);
          continue;
        }
        const ctx = p.front ? frontCtx : backCtx;
        const size = p.z * spec.scale * scale * wind.sizeScale;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(size * Math.cos(p.flip), size);
        ctx.globalAlpha = p.front ? FRONT_ALPHA : 0.5 + p.z * 0.45;
        ctx.fillStyle = colors[p.color % colors.length];
        if (theme === "fireflies") {
          // A slow pulse and a glow.
          ctx.globalAlpha *= 0.35 + 0.65 * Math.abs(Math.sin(p.sway));
          ctx.shadowColor = ctx.fillStyle;
          ctx.shadowBlur = 12 * size;
        }
        ctx.fill(shape);
        if (theme === "leaves") {
          ctx.strokeStyle = vein;
          ctx.lineWidth = 1;
          ctx.stroke(shape);
        }
        ctx.restore();
      }
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      backCtx.clearRect(0, 0, back.width, back.height);
      frontCtx.clearRect(0, 0, front.width, front.height);
    };
  }, [theme, amount, frontShare, reducedMotion]);

  if (reducedMotion) return null;
  return (
    <>
      <canvas
        ref={backRef}
        aria-hidden="true"
        data-testid="ambient-back"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      {/* Front leaves are all soft: one blur on the canvas, not one per leaf. */}
      <canvas
        ref={frontRef}
        aria-hidden="true"
        data-testid="ambient-front"
        className="pointer-events-none absolute inset-0 z-20 h-full w-full blur-[1.5px]"
      />
    </>
  );
}
