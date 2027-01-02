/**
 * Ambient drift (OPT-1175): small leaves or petals blown diagonally across
 * the game board on a slow, gusting wind, as in the Battle Effects mock
 * (artifact M9bZsfW59T9oG3nNjaJNj9). Most drift behind the cards; a few soft,
 * blurred ones pass in front for depth.
 *
 * Pure simulation: `ambient-layer.tsx` draws it. Numbers are the mock's at
 * its stage size (cards 126px wide); `k` scales sizes and speeds to the
 * board's on-screen card width so the drift keeps the mock's proportions.
 */

export type AmbientTheme = "leaves" | "petals" | "snow" | "fireflies";
/** The game menu's choices. A board theme can also use snow and fireflies. */
export type AmbientSetting = "leaves" | "petals" | "off";

export const AMBIENT_THEMES: Record<
  AmbientTheme,
  {
    path: string;
    count: number;
    scale: number;
    colorCount: number;
    /** How fast it drifts next to a leaf. */
    pace: number;
  }
> = {
  leaves: {
    path: "M0 -10 C7 -5 7 5 0 10 C-7 5 -7 -5 0 -10 Z M0 -9 L0 9",
    count: 34,
    scale: 0.9,
    colorCount: 5,
    pace: 1,
  },
  petals: {
    path: "M0 9 C-8 4 -8 -5 -3 -8 C-1.5 -9 0 -7 0 -5 C0 -7 1.5 -9 3 -8 C8 -5 8 4 0 9 Z",
    count: 38,
    scale: 0.85,
    colorCount: 4,
    pace: 1,
  },
  snow: {
    path: "M-4 0 A4 4 0 1 0 4 0 A4 4 0 1 0 -4 0 Z",
    count: 60,
    scale: 0.85,
    colorCount: 3,
    pace: 0.7,
  },
  fireflies: {
    path: "M-3 0 A3 3 0 1 0 3 0 A3 3 0 1 0 -3 0 Z",
    count: 26,
    scale: 1,
    colorCount: 3,
    pace: 0.25,
  },
};

/** The heading the drift has by default, in degrees clockwise from rightward:
 *  down and to the right. */
export const DEFAULT_HEADING = 35;

/** The mock's stage, in its own pixels. */
export const MOCK_STAGE = { w: 1200, h: 675 } as const;
/** Share of particles that drift in front of the cards, blurred. */
export const FRONT_SHARE = 0.12;
export const FRONT_BLUR_PX = 2.5;
export const FRONT_ALPHA = 0.55;
/** A frame longer than this (a background tab) steps as this. */
export const MAX_STEP_S = 0.05;

export interface Particle {
  x: number;
  y: number;
  /** Depth: size and speed factor. */
  z: number;
  front: boolean;
  rot: number;
  spin: number;
  flip: number;
  flipV: number;
  color: number;
  sway: number;
}

export type Random = () => number;

/** A new particle. `initial` scatters it anywhere; otherwise it enters from
 *  an upwind edge, picked by how much the wind crosses each one. */
export function spawnParticle(
  w: number,
  h: number,
  initial: boolean,
  random: Random = Math.random,
  {
    heading = DEFAULT_HEADING,
    frontShare = FRONT_SHARE,
  }: { heading?: number; frontShare?: number } = {}
): Particle {
  const depth = random() ** 1.6;
  const front = random() < frontShare;
  const p: Particle = {
    z: front ? 1.25 + random() * 0.5 : 0.35 + depth * 0.6,
    front,
    rot: random() * Math.PI * 2,
    spin: (random() - 0.5) * 1.6,
    flip: random() * Math.PI * 2,
    flipV: 1.5 + random() * 2.5,
    color: Math.floor(random() * 5),
    sway: random() * Math.PI * 2,
    x: 0,
    y: 0,
  };
  if (initial) {
    p.x = random() * w;
    p.y = random() * h;
    return p;
  }
  const radians = (heading * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const fromSide = Math.abs(dx) / (Math.abs(dx) + Math.abs(dy));
  if (random() < fromSide) {
    p.x = dx >= 0 ? -20 : w + 20;
    p.y = random() * h;
  } else {
    p.x = random() * w;
    p.y = dy >= 0 ? -20 : h + 20;
  }
  return p;
}

/** The wind's strength at time `t` seconds. */
export function gustAt(t: number): number {
  return 1 + 0.55 * Math.sin(t * 0.35) * Math.sin(t * 0.13 + 1);
}

/**
 * Advance one particle by `dt` seconds in place. `k` scales the mock's
 * pixel speeds to the board; `heading` turns the wind and `speed` multiplies
 * it. Returns false once it has blown 30px (scaled) past an edge and should
 * be replaced.
 */
export function stepParticle(
  p: Particle,
  dt: number,
  gust: number,
  w: number,
  h: number,
  k: number,
  { heading = DEFAULT_HEADING, speed = 1 } = {}
): boolean {
  p.sway += dt * 1.3;
  p.rot += p.spin * dt;
  p.flip += p.flipV * dt;
  const vx = 34 * gust * p.z + Math.sin(p.sway) * 8;
  const vy = 16 * p.z + Math.cos(p.sway * 0.8) * 6 + 8 * p.z;
  const turn = ((heading - DEFAULT_HEADING) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  p.x += (vx * cos - vy * sin) * speed * dt * k;
  p.y += (vx * sin + vy * cos) * speed * dt * k;
  const edge = Math.max(30 * k, 30);
  return !(p.x < -edge || p.x > w + edge || p.y < -edge || p.y > h + edge);
}

/** How many particles a board of `w`×`h` gets: the mock's count at the
 *  mock's density, measured in card widths, within half to one and a half
 *  times the mock's count. */
export function particleCount(theme: AmbientTheme, w: number, h: number, k: number): number {
  const base = AMBIENT_THEMES[theme].count;
  const area = (w * h) / (k * k);
  const ratio = area / (MOCK_STAGE.w * MOCK_STAGE.h);
  return Math.round(base * Math.max(0.5, Math.min(1.5, ratio)));
}

export function isAmbientSetting(value: unknown): value is AmbientSetting {
  return value === "leaves" || value === "petals" || value === "off";
}
