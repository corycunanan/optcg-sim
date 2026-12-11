/**
 * The opening hand in the board-center fan (2026-12-11 redesign, replacing
 * the OPT-1060 Mulligan dialog). The hand is shown in the same fan as a
 * look at the top 5 (OPT-1093); the top-center modal asks "Keep this hand?"
 * with Confirm or Mulligan. Nothing in the fan can be selected.
 *
 * This file holds the pure parts: which view the viewer gets, the copy, and
 * the flight plans. Poses are design px relative to the fan's center.
 */

import type {
  CardInstance,
  GameState,
  PromptOptions,
} from "@shared/game-types";
import { deckRiffle } from "@/lib/motion";
import { flightDurationMs } from "./card-motion";

/* ── View ───────────────────────────────────────────────────────── */

export type MulliganView =
  /** The viewer is answering the mulligan prompt. */
  | { kind: "decide" }
  /** The opponent is answering. `viewerDecided` is false while the viewer
   *  still has to decide after them (going second): their hand stays in
   *  the deck until then. */
  | { kind: "waiting"; viewerDecided: boolean };

/** True for the engine's pregame mulligan prompt. */
export function isMulliganPrompt(
  prompt: PromptOptions | null | undefined
): boolean {
  return (
    prompt?.promptType === "PLAYER_CHOICE" &&
    prompt.source === "PREGAME" &&
    prompt.effectDescription === "PREGAME_MULLIGAN"
  );
}

/** What a player sees during the mulligan phase; null outside it and for
 *  spectators (they keep the passive pregame overlay). */
export function mulliganViewOf({
  pregame,
  activePrompt,
  myIndex,
}: {
  pregame: GameState["pregame"] | null | undefined;
  activePrompt: PromptOptions | null;
  myIndex: 0 | 1 | null;
}): MulliganView | null {
  if (myIndex === null || pregame?.phase !== "MULLIGAN_DECISIONS") return null;
  if (isMulliganPrompt(activePrompt)) return { kind: "decide" };
  return {
    kind: "waiting",
    viewerDecided: pregame.mulliganDecisions[myIndex] !== null,
  };
}

export const MULLIGAN_COPY = {
  origin: "Opening hand",
  headline: "Keep this hand?",
  explainer:
    "Or mulligan once: shuffle these 5 into your deck and draw 5 new cards.",
  redrawHeadline: "Drawing 5 new cards",
  waitingHeadline: "Opponent is deciding on their opening hand",
} as const;

/** True when `hand` is a fresh hand: non-empty and sharing no instance id
 *  with `oldHand` (`applyMulligan` re-ids every returned card). */
export function isRedrawnHand(
  oldHand: readonly CardInstance[],
  hand: readonly CardInstance[]
): boolean {
  if (hand.length === 0) return false;
  const oldIds = new Set(oldHand.map((card) => card.instanceId));
  return hand.every((card) => !oldIds.has(card.instanceId));
}

/** How long the deck shuffle takes: the shared riffle plus its closing pop
 *  (`DeckRiffle`, OPT-1055), at the player's animation speed. */
export function mulliganShuffleMs(): number {
  return deckRiffle.totalMs + deckRiffle.popMs;
}

/* ── Flights ────────────────────────────────────────────────────── */

export interface FanPose {
  x: number;
  y: number;
  rotate: number;
  scale: number;
}

export interface MulliganFlight {
  from: FanPose;
  to: FanPose;
  /** Side the card shows on landing. */
  faceDown: boolean;
  /** When the card turns over, ms from the start of the move; null when it
   *  keeps its side. A fan move turns over during its flight (OPT-1128). */
  flipAtMs: number | null;
  departAtMs: number;
  durationMs: number;
  landAtMs: number;
}

export interface MulliganMovePlan {
  flights: MulliganFlight[];
  /** When the last card lands. */
  endsAtMs: number;
}

/**
 * Cards move from `from[i]` to `to[i]`, left to right, `staggerMs` apart.
 * Each card that changes side turns over as it departs. Under reduced
 * motion every card jumps at once.
 */
export function planMulliganMove({
  from,
  to,
  staggerMs,
  faceDownFrom,
  faceDownTo,
  reducedMotion = false,
}: {
  from: readonly FanPose[];
  to: readonly FanPose[];
  staggerMs: number;
  faceDownFrom: boolean;
  faceDownTo: boolean;
  reducedMotion?: boolean;
}): MulliganMovePlan {
  const flights = to.map((target, index) => {
    const start = from[index] ?? target;
    const departAtMs = reducedMotion ? 0 : index * staggerMs;
    const durationMs = reducedMotion
      ? 0
      : flightDurationMs(Math.hypot(target.x - start.x, target.y - start.y));
    return {
      from: start,
      to: target,
      faceDown: faceDownTo,
      flipAtMs: faceDownFrom === faceDownTo ? null : departAtMs,
      departAtMs,
      durationMs,
      landAtMs: departAtMs + durationMs,
    };
  });
  return {
    flights,
    endsAtMs: flights.reduce((end, flight) => Math.max(end, flight.landAtMs), 0),
  };
}
