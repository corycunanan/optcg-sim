/**
 * Geometry for DON!! given to a card (Prompt Spec §8 "Layout", OPT-1084).
 *
 * Given DON!! are individual cards tucked under their card, perpendicular to
 * it, peeking past its right edge. Values are board px in the 1920 design
 * frame, in the card's upright frame with its center at (0, 0). The group
 * rotates with its card (rested: the DON!! peek below it) and the opponent's
 * side is the same layout turned 180°.
 */

import { BOARD_CARD_H, BOARD_CARD_W } from "@/components/game/board-layout/constants";

/** A given DON!! lies landscape under an upright card. */
export const GIVEN_DON_W = 62;
export const GIVEN_DON_H = 44;
/** How far each DON!! shows past the card's edge. */
export const GIVEN_DON_PEEK = 14;
/** Largest distance between two stacked DON!! down the edge. */
export const GIVEN_DON_MAX_STEP = 16;
/** Card and DON!! are centered as one group: the card moves half the peek. */
export const GIVEN_DON_GROUP_SHIFT = GIVEN_DON_PEEK / 2;
/**
 * Smallest click target, in board px: 24 screen px at the 1280 × 640 floor
 * window, where the board scales to about 0.59 (Prompt Spec §8).
 */
export const GIVEN_DON_MIN_HIT = 42;

export interface GivenDonBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface GivenDonLayout {
  /** Distance between consecutive DON!! down the edge. */
  step: number;
  /** Each DON!!'s box, top to bottom. */
  boxes: GivenDonBox[];
  /** Each DON!!'s own click band: its visible slice of the stack, widened
   *  past the peek to the minimum target width. */
  hits: GivenDonBox[];
  /** The visible peek strip of the whole stack. */
  peek: GivenDonBox;
}

/** Distance between consecutive DON!!: at most 16, and the stack never runs
 *  past the card's own height. */
export function givenDonStep(count: number): number {
  if (count <= 1) return 0;
  return Math.min(
    GIVEN_DON_MAX_STEP,
    (BOARD_CARD_H - GIVEN_DON_H) / (count - 1),
  );
}

export function givenDonLayout(count: number): GivenDonLayout {
  const step = givenDonStep(count);
  const total = count > 0 ? GIVEN_DON_H + (count - 1) * step : 0;
  const edge = BOARD_CARD_W / 2;
  const left = edge + GIVEN_DON_PEEK - GIVEN_DON_W;
  const top0 = -total / 2;
  const boxes: GivenDonBox[] = [];
  const hits: GivenDonBox[] = [];
  for (let i = 0; i < count; i++) {
    const top = top0 + i * step;
    boxes.push({ left, top, width: GIVEN_DON_W, height: GIVEN_DON_H });
    // A covered DON!! shows a `step`-tall slice; the last shows all of it.
    const band = i === count - 1 ? GIVEN_DON_H : step;
    hits.push({ left: edge, top, width: GIVEN_DON_MIN_HIT, height: band });
  }
  return {
    step,
    boxes,
    hits,
    peek: { left: edge, top: top0, width: GIVEN_DON_PEEK, height: total },
  };
}

/** The rotation of the whole card + DON!! group, in degrees clockwise. */
export function givenDonGroupRotation({
  rotated,
  mirrored,
}: {
  /** The card is turned 90° (rested or attacking). */
  rotated: boolean;
  /** The opponent's side of the board. */
  mirrored: boolean;
}): number {
  return (rotated ? 90 : 0) + (mirrored ? 180 : 0);
}

/** How far the card moves so card and DON!! sit centered in the slot: away
 *  from the side the DON!! peek out of. */
export function givenDonGroupShift(
  count: number,
  rotation: number,
): { x: number; y: number } {
  if (count <= 0) return { x: 0, y: 0 };
  const s = GIVEN_DON_GROUP_SHIFT;
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { x: 0, y: -s };
    case 180:
      return { x: s, y: 0 };
    case 270:
      return { x: 0, y: s };
    default:
      return { x: -s, y: 0 };
  }
}

/**
 * The DON!! drawn under a card right now. DON!! staged to move away
 * (`pendingIds`) are left out; a negative `adjust` holds back DON!! still
 * flying in, and a positive one keeps DON!! the state has already returned
 * (a Refresh Phase return still under way) as stand-ins with stable ids.
 */
export function displayedGivenDon<T extends { instanceId: string }>(
  hostInstanceId: string,
  attached: readonly T[],
  adjust = 0,
  pendingIds?: ReadonlySet<string>,
): Array<T | { instanceId: string; state: "ACTIVE"; attachedTo: string }> {
  const shown: Array<T | { instanceId: string; state: "ACTIVE"; attachedTo: string }> =
    pendingIds ? attached.filter((d) => !pendingIds.has(d.instanceId)) : [...attached];
  if (adjust < 0) return shown.slice(0, Math.max(0, shown.length + adjust));
  for (let i = 0; i < adjust; i++) {
    shown.push({
      instanceId: `${hostInstanceId}:held-don:${i}`,
      state: "ACTIVE",
      attachedTo: hostInstanceId,
    });
  }
  return shown;
}
