"use client";

/**
 * OPT-366: pre-game overlay. Mounts above the scaled board whenever the
 * shared GameState carries a non-null `pregame`. Routes between three
 * sub-views based on the pregame phase:
 *
 *   - PriorityRollDisplay (PRIORITY_ROLLING / PRIORITY_CHOICE)
 *     · Animates the two d6 values from the priority decision.
 *     · For the priority decider, surfaces FirstOrSecondChoice on top.
 *     · Other player sees a waiting state.
 *
 *   - MULLIGAN_DECISIONS renders nothing here: the board shows the opening
 *     hand in its center fan (`MulliganFan`, 2026-12-11).
 *
 * Server-side phases (HAND_DEAL, LIFE_PLACEMENT, START_OF_GAME_FX) usually
 * drain in one tick on the worker. If a client briefly sees them (e.g. a slow
 * network frame), it shows a generic "preparing the game" placeholder. An
 * interactive START_OF_GAME_FX prompt is already owned by BoardModals, so the
 * overlay yields until that prompt is resolved.
 */

import type { GameAction, GameState, PromptOptions } from "@shared/game-types";
import { PriorityRollDisplay } from "./priority-roll-display";
import { FirstOrSecondChoice } from "./first-or-second-modal";

interface PregameOverlayProps {
  pregame: NonNullable<GameState["pregame"]>;
  myIndex: 0 | 1 | null;
  activePrompt: PromptOptions | null;
  onAction: (action: GameAction) => void;
}

export function PregameOverlay({
  pregame,
  myIndex,
  activePrompt,
  onAction,
}: PregameOverlayProps) {
  const phase = pregame.phase;

  if ((phase === "PRIORITY_ROLLING" || phase === "PRIORITY_CHOICE")) {
    return (
      <PriorityRollDisplay
        rolls={pregame.priorityRolls}
        priorityDeciderIndex={pregame.priorityDeciderIndex}
        myIndex={myIndex}
      >
        {phase === "PRIORITY_CHOICE" &&
          pregame.priorityDeciderIndex !== null &&
          activePrompt?.promptType === "PLAYER_CHOICE" &&
          activePrompt.effectDescription === "PREGAME_FIRST_OR_SECOND" &&
          myIndex === pregame.priorityDeciderIndex && (
            <FirstOrSecondChoice onAction={onAction} />
          )}
      </PriorityRollDisplay>
    );
  }

  // The mulligan plays on the board: the opening hand in the board-center
  // fan, Keep or Mulligan in the top-center modal (2026-12-11).
  if (phase === "MULLIGAN_DECISIONS") return null;

  if (phase === "START_OF_GAME_FX" && activePrompt) return null;

  // HAND_DEAL / START_OF_GAME_FX / LIFE_PLACEMENT / DONE — usually transient.
  return (
    <div className="bg-gb-board/85 fixed inset-0 z-[200] flex items-center justify-center backdrop-blur-sm">
      <div className="text-gb-text-bright text-lg font-semibold">
        Preparing the game…
      </div>
    </div>
  );
}
