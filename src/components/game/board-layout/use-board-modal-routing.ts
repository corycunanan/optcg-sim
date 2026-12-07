"use client";

import { useCallback, useState } from "react";
import type {
  CardDb,
  GameAction,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import { useInPlaceTargetSelection } from "./use-in-place-target-selection";
import { useDonPick } from "./use-don-pick";
import { useDonMove } from "./use-don-move";

export type ZonePreview =
  | { type: "deck"; owner: "me" | "opp" }
  | { type: "trash"; owner: "me" | "opp" }
  | { type: "life"; owner: "me" | "opp" };

interface UseBoardModalRoutingOptions {
  activePrompt: PromptOptions | null;
  /** Identifies the prompt instance, so hiding one prompt never hides the
   * next prompt of the same type. */
  activePromptId?: string | null;
  promptBlocked: boolean;
  me: PlayerState | null;
  opp: PlayerState | null;
  cardDb: CardDb;
  onAction: (action: GameAction) => void;
}

export function resolveBoardPrompt(
  activePrompt: PromptOptions | null,
  promptBlocked: boolean
): PromptOptions | null {
  return promptBlocked ? null : activePrompt;
}

/** Owns prompt visibility, zone-preview routing, and SELECT_TARGET's in-place
 * route. Prompt rendering remains in BoardModals at the composition root. */
export function useBoardModalRouting({
  activePrompt,
  activePromptId = null,
  promptBlocked,
  me,
  opp,
  cardDb,
  onAction,
}: UseBoardModalRoutingOptions) {
  const prompt = resolveBoardPrompt(activePrompt, promptBlocked);
  const promptKey = prompt
    ? (activePromptId ?? prompt.promptType)
    : null;
  const [hiddenPromptKey, setHiddenPromptKey] = useState<string | null>(null);
  const [zonePreview, setZonePreview] = useState<ZonePreview | null>(null);
  const hidePrompt = useCallback(
    () => setHiddenPromptKey(promptKey),
    [promptKey],
  );
  const showPrompt = useCallback(() => setHiddenPromptKey(null), []);
  const closeZonePreview = useCallback(() => setZonePreview(null), []);
  const isPromptHidden = promptKey !== null && hiddenPromptKey === promptKey;
  const targetSelection = useInPlaceTargetSelection({
    prompt: prompt?.promptType === "SELECT_TARGET" ? prompt : null,
    me,
    opp,
    cardDb,
    onAction,
    promptHidden: isPromptHidden,
  });

  // DON!! PLAYER_CHOICE prompts are answered on the board (Prompt Spec §8).
  const donPick = useDonPick({ prompt, me, onAction });
  // Moving given DON!! is two on-board steps (Prompt Spec §8, OPT-1106).
  const donMove = useDonMove({ prompt, me, onAction });

  return {
    prompt,
    /** "Look at board" is on for the current prompt. Overlays a prompt lays
     * over the board center (fan, grid, option cards, effect row) hide too. */
    isPromptHidden,
    hidePrompt,
    showPrompt,
    zonePreview,
    openZonePreview: setZonePreview,
    closeZonePreview,
    targetSelection,
    targetSelectionActive: !!targetSelection.prompt,
    donPick,
    donPickActive: !!donPick.spec,
    donMove,
    donMoveActive: !!donMove.prompt && !!me,
  };
}
