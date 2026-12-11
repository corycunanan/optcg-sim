"use client";

import React from "react";
import type { CardInstance, GameAction } from "@shared/game-types";
import {
  isRedrawnHand,
  mulliganShuffleMs,
  type MulliganView,
} from "@/lib/game/mulligan-motion";
import { mulliganMotion } from "@/lib/motion";

/**
 * Where the opening hand is (2026-12-11 mulligan redesign):
 *
 * - `enter`: flying off the deck into the fan.
 * - `fan`: resting in the fan; the modal asks Keep (Confirm) or Mulligan.
 * - `keep`: flying from the fan into the hand.
 * - `return`: a mulligan, flying from the fan back into the deck.
 * - `shuffle`: the deck riffles; waits for the server's new hand.
 * - `deal`: the new hand flying off the deck into the fan.
 * - `hold`: the new hand resting in the fan before it goes to the hand.
 * - `idle` / `done`: nothing in the fan.
 */
export type MulliganStage =
  | "idle"
  | "enter"
  | "fan"
  | "keep"
  | "return"
  | "shuffle"
  | "deal"
  | "hold"
  | "done";

/** Stages whose cards are moving; the fan calls `onMoveDone` as they land. */
export const MULLIGAN_MOVING_STAGES: ReadonlySet<MulliganStage> = new Set([
  "enter",
  "keep",
  "return",
  "deal",
]);

const FAN_STAGES: ReadonlySet<MulliganStage> = new Set([
  "enter",
  "fan",
  "keep",
  "return",
  "deal",
  "hold",
]);

/** Stages the scrim covers: the fan is the focus. It lifts on Keep. */
const SCRIM_STAGES: ReadonlySet<MulliganStage> = new Set([
  "enter",
  "fan",
  "return",
  "shuffle",
  "deal",
  "hold",
]);

interface FanState {
  stage: MulliganStage;
  cards: CardInstance[];
  /** The hand a mulligan returned, to recognise the new one. */
  oldCards: CardInstance[];
  /** The prompt the viewer answered: it does not reopen the fan. */
  answeredPromptId: string | null;
  shuffleNonce: number | undefined;
  shuffleDone: boolean;
}

const INITIAL: FanState = {
  stage: "idle",
  cards: [],
  oldCards: [],
  answeredPromptId: null,
  shuffleNonce: undefined,
  shuffleDone: false,
};

export type MulliganModalMode = "decide" | "redraw" | "waiting";

export interface MulliganFan {
  stage: MulliganStage;
  /** Cards in the fan (or flying to or from it). */
  cards: CardInstance[];
  /** True while the fan shows anything, so the board renders it. */
  fanOpen: boolean;
  scrim: boolean;
  /** The bottom hand is hidden while its cards are in the fan or still in
   *  the deck (going second, before the viewer decides). */
  handHidden: boolean;
  /** Which modal the top-center slot shows; null for none. */
  modal: MulliganModalMode | null;
  /** Keep and Mulligan are live only while the hand rests in the fan. */
  canAnswer: boolean;
  /** Plays the riffle on the viewer's deck pile while set. */
  shuffleNonce: number | undefined;
  /** True from the first fan until the hand is back: the board's own deck
   *  shuffle pulse is replaced by `shuffleNonce`. */
  ownsDeck: boolean;
  confirm: () => void;
  mulligan: () => void;
  onMoveDone: (stage: MulliganStage) => void;
}

/**
 * The opening-hand mulligan as a board-center fan. The fan's motion lives in
 * `MulliganFan`; this hook only sequences the stages and sends the answer.
 * The redraw's return and shuffle cover the server round trip: the new
 * hand is dealt once both the riffle has ended and the hand has arrived.
 */
export function useMulliganFan({
  view,
  hand,
  promptId,
  onAction,
}: {
  view: MulliganView | null;
  hand: readonly CardInstance[];
  promptId: string | null;
  onAction: (action: GameAction) => void;
}): MulliganFan {
  const [state, setState] = React.useState<FanState>(INITIAL);
  const promptKey = promptId ?? "mulligan";

  // A mulligan prompt the viewer has not answered opens the fan. Set during
  // render, so the hand is never shown for a frame first.
  const opens =
    view?.kind === "decide" &&
    state.answeredPromptId !== promptKey &&
    (state.stage === "idle" || state.stage === "done") &&
    hand.length > 0;
  if (opens) {
    setState({
      ...INITIAL,
      shuffleNonce: state.shuffleNonce,
      stage: "enter",
      cards: [...hand],
    });
  }

  const confirm = React.useCallback(() => {
    if (state.stage !== "fan") return;
    onAction({ type: "PLAYER_CHOICE", choiceId: "KEEP" });
    setState((current) => ({
      ...current,
      stage: "keep",
      answeredPromptId: promptKey,
    }));
  }, [onAction, promptKey, state.stage]);

  const mulligan = React.useCallback(() => {
    if (state.stage !== "fan") return;
    onAction({ type: "PLAYER_CHOICE", choiceId: "REDRAW" });
    setState((current) => ({
      ...current,
      stage: "return",
      oldCards: current.cards,
      answeredPromptId: promptKey,
      shuffleDone: false,
    }));
  }, [onAction, promptKey, state.stage]);

  const onMoveDone = React.useCallback((stage: MulliganStage) => {
    setState((current) => {
      if (current.stage !== stage) return current;
      switch (stage) {
        case "enter":
          return { ...current, stage: "fan" };
        case "deal":
          return { ...current, stage: "hold" };
        case "keep":
          return { ...current, stage: "done", cards: [] };
        case "return":
          return {
            ...current,
            stage: "shuffle",
            shuffleNonce: (current.shuffleNonce ?? 0) + 1,
          };
        default:
          return current;
      }
    });
  }, []);

  // Shuffle: the riffle plays out, then the new hand (once it is here) is
  // dealt. If the server never sends one, stop waiting and show the hand.
  React.useEffect(() => {
    if (state.stage !== "shuffle" || state.shuffleDone) return;
    const id = window.setTimeout(
      () => setState((current) => ({ ...current, shuffleDone: true })),
      mulliganShuffleMs()
    );
    return () => window.clearTimeout(id);
  }, [state.stage, state.shuffleDone]);
  const newHandHere =
    state.stage === "shuffle" && isRedrawnHand(state.oldCards, hand);
  React.useEffect(() => {
    if (state.stage !== "shuffle" || !state.shuffleDone) return;
    if (newHandHere) {
      setState((current) => ({ ...current, stage: "deal", cards: [...hand] }));
      return;
    }
    const id = window.setTimeout(
      () => setState((current) => ({ ...current, stage: "done", cards: [] })),
      mulliganMotion.newHandTimeoutMs
    );
    return () => window.clearTimeout(id);
  }, [state.stage, state.shuffleDone, newHandHere, hand]);

  // Hold: the new hand is final (one mulligan per game), so after a beat it
  // goes to the hand on its own.
  React.useEffect(() => {
    if (state.stage !== "hold") return;
    const id = window.setTimeout(
      () =>
        setState((current) =>
          current.stage === "hold" ? { ...current, stage: "keep" } : current
        ),
      mulliganMotion.holdMs
    );
    return () => window.clearTimeout(id);
  }, [state.stage]);

  const stage = opens ? "enter" : state.stage;
  const fanOpen = FAN_STAGES.has(stage);
  const busy = stage !== "idle" && stage !== "done";
  const waitingForTurn = view?.kind === "waiting" && !view.viewerDecided;

  let modal: MulliganModalMode | null = null;
  if (stage === "enter" || stage === "fan") modal = "decide";
  else if (
    stage === "return" ||
    stage === "shuffle" ||
    stage === "deal" ||
    stage === "hold"
  ) {
    modal = "redraw";
  } else if (view?.kind === "waiting") modal = "waiting";

  return {
    stage,
    cards: opens ? [...hand] : state.cards,
    fanOpen,
    scrim: SCRIM_STAGES.has(stage),
    handHidden: busy || waitingForTurn,
    modal,
    canAnswer: stage === "fan",
    shuffleNonce: state.shuffleNonce,
    ownsDeck: busy,
    confirm,
    mulligan,
    onMoveDone,
  };
}
