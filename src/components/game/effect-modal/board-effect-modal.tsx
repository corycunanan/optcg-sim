"use client";

import React from "react";
import type {
  CardDb,
  GameAction,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import {
  effectModalHeadline,
  effectModalOrigin,
  effectModalSource,
  isOpponentCard,
} from "@/lib/game/effect-modal";
import { EffectModal, type EffectModalAction } from "./effect-modal";

export interface BoardEffectModalProps {
  prompt: PromptOptions;
  cardDb: CardDb;
  myIndex: 0 | 1 | null;
  me: PlayerState | null;
  opp: PlayerState | null;
  onAction: (action: GameAction) => void;
  /** "Look at board" state, owned by the board's prompt routing so the
   * overlays a prompt lays over the board center can hide with it. */
  hidden: boolean;
  onToggleHidden: () => void;
}

/** Actions for a prompt rendered in the modal, left to right, primary last. */
export function effectModalActions(
  prompt: PromptOptions,
  onAction: (action: GameAction) => void
): EffectModalAction[] {
  switch (prompt.promptType) {
    case "OPTIONAL_EFFECT":
      // Nothing to pick, so Activate commits on one click (Prompt Spec §3).
      return [
        {
          id: "skip",
          label: "Skip",
          onSelect: () => onAction({ type: "PASS" }),
        },
        {
          id: "activate",
          label: "Activate",
          primary: true,
          onSelect: () =>
            onAction({ type: "PLAYER_CHOICE", choiceId: "activate" }),
        },
      ];
    default:
      return [];
  }
}

/** Maps the active prompt onto the effect modal (Prompt Spec §2, §5). */
export function BoardEffectModal({
  prompt,
  cardDb,
  myIndex,
  me,
  opp,
  onAction,
  hidden,
  onToggleHidden,
}: BoardEffectModalProps) {
  const source = effectModalSource(prompt);
  const origin = effectModalOrigin({
    prompt,
    cardDb,
    opponentSource: isOpponentCard(source?.instanceId, myIndex, me, opp),
  });
  const effectText =
    "effectDescription" in prompt ? prompt.effectDescription : undefined;

  return (
    <EffectModal
      cardDb={cardDb}
      source={source}
      origin={origin}
      headline={effectModalHeadline(prompt)}
      effectText={effectText || undefined}
      actions={effectModalActions(prompt, onAction)}
      hidden={hidden}
      onToggleHidden={onToggleHidden}
    />
  );
}
