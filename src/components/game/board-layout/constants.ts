import type { CardInstance, DonInstance } from "@shared/game-types";

/* ─── Geometry (reference: GAME-BOARD-LAYOUT-REFERENCE.md) ────────── */

export const NAVBAR_H = 48;
export const SQUARE = 112;
export const HAND_CARD_W = 84;
export const HAND_CARD_H = 118;
export const MID_ZONE_H = 64;
/** Horizontal gaps widened for the board layout spec (OPT-1071, BOARD-LAYOUT-SPEC §2):
 *  zone gaps +15%, side-column gaps +25%, so FIELD_W is 910. */
export const CHAR_ROW_GAP = 11.5;
export const ZONE_GAP = 40;
export const ROW_GAP = 20;
export const LEADER_GAP = 11.5;
export const SIDE_ZONE_GAP = 12;

export const CHAR_ROW_W = 5 * SQUARE + 4 * CHAR_ROW_GAP;
export const FIELD_W = SQUARE + ZONE_GAP + CHAR_ROW_W + ZONE_GAP + SQUARE;
export const FIELD_H = SQUARE + ROW_GAP + SQUARE;
export const BOARD_CONTENT_H = FIELD_H + MID_ZONE_H + FIELD_H;

export const MIN_HAND_BOARD_GAP = 30;
export const PLAYER_HAND_VIEWPORT_MARGIN = 20;

export const BOARD_CARD_W = 80;
export const BOARD_CARD_H = SQUARE;
export const CARD_OFFSET_X = (SQUARE - BOARD_CARD_W) / 2;

/* ─── Life and DON!! deck column (OPT-1085, BOARD-LAYOUT-SPEC §4) ──── */

/** Life cards lie sideways: a field card turned a quarter (112 × 80). */
export const LIFE_CARD_W = BOARD_CARD_H;
export const LIFE_CARD_H = BOARD_CARD_W;
/** How far the Life cascade may reach past the top Life card, in total. */
export const LIFE_CASCADE_MAX = 60;
/** The most one Life card peeks past the one above it. */
export const LIFE_STRIP_MAX = 30;
/** The whole Life column: the top card plus the cascade behind it. */
export const LIFE_COLUMN_H = LIFE_CARD_H + LIFE_CASCADE_MAX;
/** DON!! deck backs: small portrait cards fanned across the column. */
export const DON_DECK_CARD_W = 60;
export const DON_DECK_CARD_H = 84;
/** Space between the Life column and the DON!! deck fan. */
export const LIFE_DON_DECK_GAP = FIELD_H - LIFE_COLUMN_H - DON_DECK_CARD_H;

/** Strip each Life card shows past the one above it: `min(30, 60/(n-1))`. */
export function lifeStrip(count: number): number {
  return count > 1 ? Math.min(LIFE_STRIP_MAX, LIFE_CASCADE_MAX / (count - 1)) : 0;
}

/** Horizontal step between DON!! deck backs so the fan always spans the Life
 *  column (`52/(n-1)`); a single card has no step and sits centered. */
export function donDeckFanStep(count: number): number {
  return count > 1 ? (SQUARE - DON_DECK_CARD_W) / (count - 1) : 0;
}

/** DON!! art used when a player has no DON!! art selected. */
export const DEFAULT_DON_IMG = "/images/DON/default.jpg";

/* ─── Viewport measurement ────────────────────────────────────────── */

export function getViewportSize() {
  if (typeof window === "undefined") {
    return { width: FIELD_W, height: BOARD_CONTENT_H + 2 * HAND_CARD_H };
  }
  const vv = window.visualViewport;
  if (vv) return { width: vv.width, height: vv.height };
  return {
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
  };
}

/* ─── Drag & Drop payload types ───────────────────────────────────── */

export interface HandCardDrag {
  type: "hand-card";
  card: CardInstance;
  /** Advisory only: false suppresses legal-target signals but still permits an attempt. */
  affordable?: boolean;
}

export interface ActiveDonDrag {
  type: "active-don";
  don: DonInstance;
}

export interface AttackerDrag {
  type: "attacker";
  card: CardInstance;
}

export interface RedistributeDonDrag {
  type: "redistribute-don";
  don: DonInstance;
  fromCardInstanceId: string;
}

/** A cost-area DON!! held to answer a give-DON!! recipient pick (OPT-1121). */
export interface GiveDonDrag {
  type: "give-don";
  don: DonInstance;
}

export type DragPayload =
  | HandCardDrag
  | ActiveDonDrag
  | AttackerDrag
  | RedistributeDonDrag
  | GiveDonDrag;

/**
 * Drags that answer the open prompt rather than start a new action: a given
 * DON!! dropped on a recipient answers REDISTRIBUTE_DON (OPT-1107), and a
 * cost-area DON!! dropped on a recipient answers a give pick (OPT-1121). A
 * lock on board input while a prompt is open must exempt these.
 */
export function isPromptAnswerDrag(type: DragPayload["type"] | null | undefined): boolean {
  return type === "redistribute-don" || type === "give-don";
}

/* ─── Top-center effect modal (docs/design/PROMPT-SPEC.md §2) ─────── */

/** Board px values from the consolidated prompt mock, whose board frame puts
 *  the field's top edge at board y 190 and the modal's top at board y 88,
 *  just under the navbar. The modal is laid out in the field's own zoomed
 *  coordinates, so its top is expressed relative to the field's top edge. */
export const EFFECT_MODAL_FIELD_OFFSET_Y = 88 - 190;
/** One fixed width in every state, centered on the field. */
export const EFFECT_MODAL_W = 860;
/** Source card art preview. */
export const EFFECT_MODAL_SOURCE_W = 52;
export const EFFECT_MODAL_SOURCE_H = 73;
/** Space between the text column and the button row. */
export const EFFECT_MODAL_BUTTON_GAP = 72;
/** "Look at board" and Reset sit this far out from the modal's right edge. */
export const EFFECT_MODAL_SIDE_GAP = 12;
