import { getArrow, getBoxToBoxArrow } from "perfect-arrows";
import type { GameEvent } from "@shared/game-types";

/**
 * Battle effects (Linear project "Battle Effects", OPT-1172..1177): the
 * geometry and timing of the chevron attack arrow, the strike and the K.O.,
 * taken from the approved mock (artifact M9bZsfW59T9oG3nNjaJNj9, source
 * `attack-arrow-ambient-preview.html`). The mock is the spec: every number
 * here is the mock's, at its stage size, and `fxScale` converts pixel sizes
 * to the board's on-screen card size.
 *
 * Pure: no DOM, no React. `battle-fx-layer.tsx` draws with these.
 */

export interface FxBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A quadratic curve: start, control, end. */
export type ArrowCurve = readonly [
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  ex: number,
  ey: number,
];

/** `straights: false` is required: without it, aligned cards get a straight
 *  line instead of the bowed arrow. */
export const ARROW_OPTIONS = { bow: 0.25, stretch: 0.3, straights: false } as const;
export const ARROW_PAD_END = 8;
export const CHEVRON_COUNT = 13;
export const CHEVRON_POINTS = "-14,-12 5,0 -14,12 -7,0";
export const CHEVRON_STROKE_WIDTH = 1.5;
export const CHEVRON_GLOW_BLUR = 3;
/** One chevron's trip along the curve. */
export const ARROW_FLOW_MS = 600;
export const ARROW_STRIKE_FLOW_MS = 260;
/** `glowOn` while aiming, once declared, and at the strike. */
export const GLOW_AIM = 0;
export const GLOW_DECLARED = 0.6;
export const GLOW_STRIKE = 1;
export const ARROW_FADE_MS = 160;
/** The arrow swings to a Blocker over this long, easeOutCubic. */
export const REDIRECT_SWING_MS = 380;

/** The mock's card width at its stage size (10.5% of a 1200px stage). Pixel
 *  sizes (chevrons, blur, burst lines) scale by the board card's on-screen
 *  width over this, so they keep the mock's proportion to the cards. */
export const MOCK_CARD_W = 126;

export function fxScale(cardBox: FxBox): number {
  const portraitW = Math.min(cardBox.w, cardBox.h);
  return portraitW > 0 ? portraitW / MOCK_CARD_W : 1;
}

function toCurve(points: number[]): ArrowCurve {
  return [points[0], points[1], points[2], points[3], points[4], points[5]];
}

/** The arrow from the attacker's card to a target card. */
export function boxArrow(from: FxBox, to: FxBox): ArrowCurve {
  return toCurve(
    getBoxToBoxArrow(from.x, from.y, from.w, from.h, to.x, to.y, to.w, to.h, {
      ...ARROW_OPTIONS,
      padEnd: ARROW_PAD_END,
    })
  );
}

/** The arrow from the attacker's card to the pointer while aiming: it leaves
 *  the card's top edge and ends a little below the pointer, under the card
 *  being dragged. */
export function pointerArrow(from: FxBox, px: number, py: number): ArrowCurve {
  return toCurve(
    getArrow(from.x + from.w / 2, from.y, px, py + from.h * 0.2, ARROW_OPTIONS)
  );
}

export function curvePoint(curve: ArrowCurve, u: number): [number, number] {
  const [sx, sy, cx, cy, ex, ey] = curve;
  const a = (1 - u) ** 2;
  const b = 2 * (1 - u) * u;
  const c = u * u;
  return [a * sx + b * cx + c * ex, a * sy + b * cy + c * ey];
}

/** Tangent angle in degrees at `u`. */
export function curveAngle(curve: ArrowCurve, u: number): number {
  const [sx, sy, cx, cy, ex, ey] = curve;
  const dx = 2 * (1 - u) * (cx - sx) + 2 * u * (ex - cx);
  const dy = 2 * (1 - u) * (cy - sy) + 2 * u * (ey - cy);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

export interface ChevronPose {
  x: number;
  y: number;
  angle: number;
  scale: number;
  opacity: number;
}

/**
 * Chevron `j` of `CHEVRON_COUNT` at flow `phase` (0..1, looping): they grow
 * from .7 to 1.3 along the curve, fade in over the first quarter and out
 * over the last sixth.
 */
export function chevronPose(
  curve: ArrowCurve,
  j: number,
  phase: number,
  alpha = 1,
  reach = 1
): ChevronPose {
  const u = ((j + phase) / CHEVRON_COUNT) * reach;
  const [x, y] = curvePoint(curve, u);
  return {
    x,
    y,
    angle: curveAngle(curve, u),
    scale: 0.7 + u * 0.6,
    opacity: Math.max(0, Math.min(1, u * 4, (1 - u) * 6 + 0.2)) * alpha,
  };
}

export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export function lerpBox(a: FxBox, b: FxBox, t: number): FxBox {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    w: a.w + (b.w - a.w) * t,
    h: a.h + (b.h - a.h) * t,
  };
}

// ─── Strike (OPT-1174) ──────────────────────────────────────────────────

/** The attacker's lunge along the arrow. */
export const LUNGE_MS = 700;
/** The arrow fades and the slash starts this far into the lunge. */
export const SLASH_AT_MS = 360;
/** The hit burst follows the slash start by this much. */
export const BURST_AFTER_SLASH_MS = 110;
/** The K.O. starts this long after the lunge ends. */
export const KO_AFTER_LUNGE_MS = 200;
export const SLASH_MS = 480;
export const SLASH_SECOND_DELAY_MS = 130;
export const SLASH_EASE = [0.3, 0.8, 0.2, 1] as const;
export const SHAKE_MS = 320;
export const FLASH_MS = 260;
export const BURST_LINES_MS = 520;
export const BURST_RING_MS = 480;
export const BURST_RING2_DELAY_MS = 90;
export const BURST_RING2_MS = 520;

/** How far along the arrow the attacker is at lunge progress `t` (0..1): it
 *  accelerates to 78% of the way over the first 70%, then comes home. */
export function lungeProgress(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.7 ? (c / 0.7) ** 2 * 0.78 : 0.78 * (1 - (c - 0.7) / 0.3);
}

/** The lunge as 11 linear keyframes of CSS `translate` offsets (the mock's
 *  sampling), relative to the curve start. Animate `translate`, never
 *  `transform`: a rested card's `rotate` would turn a transform. */
export function lungeKeyframes(
  curve: ArrowCurve,
  scale = 1
): Array<{ translate: string; offset: number }> {
  const [x0, y0] = curvePoint(curve, 0);
  const frames: Array<{ translate: string; offset: number }> = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const [x, y] = curvePoint(curve, lungeProgress(t));
    const dx = Math.round(((x - x0) / scale) * 100) / 100;
    const dy = Math.round(((y - y0) / scale) * 100) / 100;
    frames.push({ translate: `${dx}px ${dy}px`, offset: t });
  }
  return frames;
}

export const SHAKE_KEYFRAMES = [
  { translate: "0px 0px" },
  { translate: "-6px 3px" },
  { translate: "5px -4px" },
  { translate: "-3px 2px" },
  { translate: "0px 0px" },
] as const;

export const FLASH_KEYFRAMES = [
  { filter: "brightness(2.2) saturate(0.4)" },
  { filter: "brightness(1) saturate(1)" },
] as const;

/** Slash strokes in a 200×120 viewBox sized 2.4× the card width by 1.5× its
 *  height, centered on the defender. */
export const SLASH_VIEWBOX = { w: 200, h: 120 } as const;
export const SLASH_STROKES = [
  { d: "M8 104 Q 100 70 192 14", glowWidth: 14, coreWidth: 4, delayMs: 0, tone: "a" },
  { d: "M20 20 Q 104 52 186 100", glowWidth: 10, coreWidth: 3, delayMs: SLASH_SECOND_DELAY_MS, tone: "b" },
] as const;

export function slashBox(defender: FxBox): FxBox {
  const w = defender.w * 2.4;
  const h = defender.h * 1.5;
  return {
    x: defender.x + defender.w / 2 - w / 2,
    y: defender.y + defender.h / 2 - h / 2,
    w,
    h,
  };
}

export interface BurstLine {
  angle: number;
  /** Radius from the defender's center at the start and end. */
  r0: number;
  r1: number;
  /** Line length at the start and end. */
  len0: number;
  len1: number;
  /** Stroke width at the start and end. */
  width0: number;
  width1: number;
  /** 0, 1, 2: burst tone a, b, c. */
  tone: 0 | 1 | 2;
}

/** 12 lines radiating from .25w to 1.1w, length 22→6, stroke 7→0, colors
 *  cycling, all turned by one random offset of 0–30deg. `w` is the
 *  defender's portrait card width; `k` the pixel scale (`fxScale`). */
export function burstLines(w: number, k: number, angleOffset: number): BurstLine[] {
  return Array.from({ length: 12 }, (_, i) => ({
    angle: angleOffset + (i * 360) / 12,
    r0: w * 0.25,
    r1: w * 1.1,
    len0: 22 * k,
    len1: 6 * k,
    width0: 7 * k,
    width1: 0,
    tone: (i % 3) as 0 | 1 | 2,
  }));
}

/** The battle whose strike a batch of events plays: the first event that
 *  shows the attack connecting. */
export function isStrikeAnchor(event: GameEvent): boolean {
  switch (event.type) {
    case "COMBAT_VICTORY":
      return true;
    case "CARD_KO":
      return (event.payload as { cause?: string }).cause === "BATTLE";
    case "DAMAGE_DEALT": {
      const p = event.payload;
      return (
        (p.damageSource === undefined || p.damageSource === "BATTLE") &&
        !!p.attackerInstanceId &&
        p.firstDamageOfAttack !== false
      );
    }
    default:
      return false;
  }
}

/** The attacker and defender a strike anchor names, when it names them. A
 *  Leader hit names only the attacker. */
export function strikeCombatants(
  event: GameEvent
): { attackerInstanceId: string | null; targetInstanceId: string | null } {
  switch (event.type) {
    case "COMBAT_VICTORY":
      return {
        attackerInstanceId: event.payload.cardInstanceId,
        targetInstanceId: event.payload.targetInstanceId,
      };
    case "CARD_KO":
      return {
        attackerInstanceId: null,
        targetInstanceId: event.payload.cardInstanceId ?? null,
      };
    case "DAMAGE_DEALT":
      return {
        attackerInstanceId: event.payload.attackerInstanceId ?? null,
        targetInstanceId: null,
      };
    default:
      return { attackerInstanceId: null, targetInstanceId: null };
  }
}
