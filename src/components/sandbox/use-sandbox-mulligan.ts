"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  GameAction,
  GameState,
  PlayerState,
} from "@shared/game-types";
import type { Scenario } from "@/lib/sandbox/scenarios";

/** Stand-in for the server's round trip after an answer. */
const SERVER_MS = 250;
/** How long the sandbox opponent takes to decide after the viewer. */
const OPPONENT_DECIDES_MS = 2500;

/**
 * The pregame around a mulligan scenario's prompt (2026-12-11). The sandbox
 * has no engine pregame, so this plays the server's part: MULLIGAN_DECISIONS
 * while anyone is deciding, the redrawn hand after a Mulligan, and the game
 * start once both players have decided. Scenarios without `mulligan` get
 * `pregame: null` and the actions pass straight through.
 */
export function useSandboxMulligan({
  scenario,
  me,
  promptActive,
  onAction,
}: {
  scenario: Scenario;
  me: PlayerState | null;
  promptActive: boolean;
  onAction: (action: GameAction) => void;
}): {
  pregame: GameState["pregame"];
  me: PlayerState | null;
  onAction: (action: GameAction) => void;
} {
  const setup = scenario.mulligan ?? null;
  const viewer = scenario.initialState.myIndex;
  const opponent: 0 | 1 = viewer === 0 ? 1 : 0;
  const [decisions, setDecisions] = useState<[boolean | null, boolean | null]>(
    [null, null]
  );
  const [redrawn, setRedrawn] = useState(false);
  const [started, setStarted] = useState(false);

  // Going second: the opponent has decided once the viewer's prompt opens.
  const opponentDecided =
    decisions[opponent] !== null || (!!setup && !setup.viewerFirst && promptActive);
  const shown: [boolean | null, boolean | null] = [...decisions];
  if (opponentDecided && shown[opponent] === null) shown[opponent] = false;

  const viewerDecided = shown[viewer] !== null;
  // Going first: the opponent decides a beat after the viewer.
  useEffect(() => {
    if (!setup?.viewerFirst || !viewerDecided || decisions[opponent] !== null) {
      return;
    }
    const id = window.setTimeout(
      () =>
        setDecisions((current) => {
          const next: [boolean | null, boolean | null] = [...current];
          next[opponent] = false;
          return next;
        }),
      OPPONENT_DECIDES_MS
    );
    return () => window.clearTimeout(id);
  }, [setup, viewerDecided, decisions, opponent]);

  const bothDecided = shown[0] !== null && shown[1] !== null;
  useEffect(() => {
    if (!setup || !bothDecided || started) return;
    const id = window.setTimeout(() => setStarted(true), SERVER_MS);
    return () => window.clearTimeout(id);
  }, [setup, bothDecided, started]);

  const wrapped = useCallback(
    (action: GameAction) => {
      if (setup && action.type === "PLAYER_CHOICE" && promptActive) {
        const redraw = action.choiceId === "REDRAW";
        window.setTimeout(() => {
          if (redraw) setRedrawn(true);
          setDecisions((current) => {
            const next: [boolean | null, boolean | null] = [...current];
            next[viewer] = redraw;
            // Going second: the opponent had already decided.
            if (!setup.viewerFirst && next[opponent] === null) {
              next[opponent] = false;
            }
            return next;
          });
        }, SERVER_MS);
      }
      onAction(action);
    },
    [setup, promptActive, viewer, opponent, onAction]
  );

  if (!setup) return { pregame: null, me, onAction };
  return {
    pregame: started
      ? null
      : {
          phase: "MULLIGAN_DECISIONS",
          priorityRolls: null,
          priorityDeciderIndex: null,
          firstPlayerIndex: setup.viewerFirst ? viewer : opponent,
          mulliganDecisions: shown,
          startOfGameEffectsResolved: [false, false],
        },
    me: me && redrawn ? { ...me, hand: setup.redrawHand } : me,
    onAction: wrapped,
  };
}
