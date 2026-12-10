/**
 * Game animation speed (OPT-1126): one client-only factor that scales every
 * in-game animation. 2 plays twice as fast (durations, delays and staggers
 * halve); 0.75 plays slower. Gameplay never reads it, and it never reaches
 * the game server.
 *
 * The factor lives here, outside React, because the motion tokens in
 * `src/lib/motion.ts` read it through getters whenever a component or a
 * timer reads a duration. A setting changed mid-game therefore applies to
 * the next animation that starts. `AnimationSpeedProvider` keeps it in step
 * with the player's saved setting.
 *
 * Reduced motion is separate and still wins: those paths keep their own
 * (instant or fade-only) timing at any speed.
 */

/** The steps a player can choose, slowest first. */
export const ANIMATION_SPEEDS = [0.75, 1, 1.5, 2] as const;
export type AnimationSpeed = (typeof ANIMATION_SPEEDS)[number];
export const DEFAULT_ANIMATION_SPEED: AnimationSpeed = 1;

export const ANIMATION_SPEED_LABELS: Record<AnimationSpeed, string> = {
  0.75: "Slow",
  1: "Normal",
  1.5: "Fast",
  2: "Fastest",
};

let current: AnimationSpeed = DEFAULT_ANIMATION_SPEED;
const listeners = new Set<() => void>();

/** A stored value back to a speed step; anything unknown is Normal. */
export function resolveAnimationSpeed(value: unknown): AnimationSpeed {
  return (ANIMATION_SPEEDS as readonly unknown[]).includes(value)
    ? (value as AnimationSpeed)
    : DEFAULT_ANIMATION_SPEED;
}

export function getAnimationSpeed(): AnimationSpeed {
  return current;
}

export function setAnimationSpeed(speed: AnimationSpeed): void {
  const next = resolveAnimationSpeed(speed);
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

/** For `useSyncExternalStore`. */
export function subscribeAnimationSpeed(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A length of time (any unit) at the current speed. */
export function motionTime(value: number): number {
  return current === 1 ? value : value / current;
}

/** Property names that hold a length of time in the motion tokens. */
function isTimeKey(key: string): boolean {
  return (
    key === "duration" ||
    key === "delay" ||
    key === "visualDuration" ||
    key === "repeatDelay" ||
    /Ms$/.test(key) ||
    key === "msPerPx"
  );
}

/**
 * A deep copy of a token tree whose time values read at the current speed.
 * Lengths of time (`duration`, `delay`, `…Ms`, `msPerPx`) divide by the
 * factor; spring `stiffness` and `damping` scale so the spring's motion plays
 * that much faster (time scales by 1/k when stiffness scales by k² and
 * damping by k). Everything else (distances, scales, keyframes, `times`) is
 * copied as is. Keys listed in `skip` (with their subtrees) stay at 1×:
 * hover and press feedback. So do reduced-motion fallbacks (keys ending in
 * "reduced"), since reduced motion keeps its own timing at any speed.
 */
export function speedScaled<T>(tree: T, skip: ReadonlySet<string> = new Set()): T {
  if (Array.isArray(tree) || tree === null || typeof tree !== "object") {
    return tree;
  }
  const source = tree as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    const value = source[key];
    // Reduced-motion fallbacks keep their own timing at any speed.
    if (skip.has(key) || /reduced$/i.test(key)) {
      out[key] = value;
      continue;
    }
    if (typeof value === "number" && isTimeKey(key)) {
      Object.defineProperty(out, key, {
        enumerable: true,
        get: () => motionTime(value),
      });
    } else if (typeof value === "number" && key === "stiffness") {
      Object.defineProperty(out, key, {
        enumerable: true,
        get: () => value * current * current,
      });
    } else if (typeof value === "number" && key === "damping") {
      Object.defineProperty(out, key, {
        enumerable: true,
        get: () => value * current,
      });
    } else {
      out[key] = speedScaled(value, skip);
    }
  }
  return out as T;
}
