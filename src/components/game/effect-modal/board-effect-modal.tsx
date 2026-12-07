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
  pickHelperLine,
} from "@/lib/game/effect-modal";
import {
  promptButtons,
  type PromptButton,
  type PromptButtonWord,
} from "@/lib/game/prompt-commit";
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
  /** The staged on-board pick of a `SELECT_TARGET` prompt. */
  pick?: StagedPick | null;
  /** The staged on-board DON!! pick of a DON!! `PLAYER_CHOICE` prompt
   * (Prompt Spec §8). */
  donPick?: StagedDonPick | null;
}

/** A staged DON!! pick: the copy and count rules come with it, because the
 * prompt itself is a list of named choices. */
export interface StagedDonPick extends StagedPick {
  headline: string;
  helper: string;
  countMin: number;
  countMax: number;
  /** The prompt accepts Skip. */
  skippable: boolean;
}

/** What the modal needs from an on-board pick it does not own. */
export interface StagedPick {
  selectedCount: number;
  /** The staged selection satisfies every constraint of the prompt. */
  canConfirm: boolean;
  confirm: () => void;
  skip: () => void;
  clear: () => void;
}

/** Wires each button word of a prompt to the action it sends. */
export function bindPromptButtons(
  buttons: readonly PromptButton[],
  handlers: Partial<Record<PromptButtonWord, () => void>>
): EffectModalAction[] {
  return buttons.map((button) => {
    const onSelect = handlers[button.word];
    return {
      ...button,
      disabled: button.disabled || !onSelect,
      onSelect: onSelect ?? (() => {}),
    };
  });
}

/** Actions for a prompt rendered in the modal, left to right, primary last. */
export function effectModalActions(
  prompt: PromptOptions,
  onAction: (action: GameAction) => void,
  pick?: StagedPick | null,
  donPick?: StagedDonPick | null
): EffectModalAction[] {
  switch (prompt.promptType) {
    case "PLAYER_CHOICE":
      if (!donPick) return [];
      return bindPromptButtons(
        promptButtons({
          kind: "pick",
          // Choosing no DON!! is Skip, never an empty Confirm (§4).
          countMin: Math.max(1, donPick.countMin),
          countMax: donPick.countMax,
          selectedCount: donPick.selectedCount,
          selectionLegal: donPick.canConfirm,
          optional: donPick.skippable,
        }),
        { Confirm: donPick.confirm, Skip: donPick.skip }
      );
    case "SELECT_TARGET":
      if (!pick) return [];
      return bindPromptButtons(
        promptButtons({
          kind: "pick",
          countMin: prompt.countMin,
          countMax: prompt.countMax,
          selectedCount: pick.selectedCount,
          selectionLegal: pick.canConfirm,
        }),
        { Confirm: pick.confirm, Skip: pick.skip }
      );
    case "OPTIONAL_EFFECT":
      // Nothing to pick, so Activate commits on one click (§3).
      return bindPromptButtons(promptButtons({ kind: "optional-effect" }), {
        Skip: () => onAction({ type: "PASS" }),
        Activate: () =>
          onAction({ type: "PLAYER_CHOICE", choiceId: "activate" }),
      });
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
  pick = null,
  donPick = null,
}: BoardEffectModalProps) {
  const source = effectModalSource(prompt);
  const origin = effectModalOrigin({
    prompt,
    cardDb,
    opponentSource: isOpponentCard(source?.instanceId, myIndex, me, opp),
    cost: "actionLabel" in prompt && prompt.actionLabel === "Pay Cost",
  });
  const isPick = prompt.promptType === "SELECT_TARGET" && !!pick;
  const isDonPick = prompt.promptType === "PLAYER_CHOICE" && !!donPick;
  const staged = isPick ? pick : isDonPick ? donPick : null;
  const effectText =
    "effectDescription" in prompt ? prompt.effectDescription : undefined;

  return (
    <EffectModal
      cardDb={cardDb}
      source={source}
      origin={origin}
      headline={isDonPick && donPick ? donPick.headline : effectModalHeadline(prompt)}
      effectText={effectText || undefined}
      helper={
        isPick && prompt.promptType === "SELECT_TARGET"
          ? pickHelperLine(prompt, me, opp)
          : isDonPick && donPick
            ? donPick.helper
            : undefined
      }
      actions={effectModalActions(prompt, onAction, pick, donPick)}
      hidden={hidden}
      onToggleHidden={onToggleHidden}
      reset={
        staged
          ? { onReset: staged.clear, disabled: staged.selectedCount === 0 }
          : undefined
      }
    />
  );
}
