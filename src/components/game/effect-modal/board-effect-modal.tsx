"use client";

import React from "react";
import type {
  CardDb,
  GameAction,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import {
  effectModalEffectText,
  effectModalHeadline,
  effectModalOrigin,
  effectModalSource,
  isOpponentCard,
  pickHelperLine,
} from "@/lib/game/effect-modal";
import {
  choiceValue,
  classifyPlayerChoice,
  MAX_NUMBER_BUTTONS,
} from "@/lib/game/player-choice";
import {
  promptButtons,
  type PromptButton,
  type PromptButtonWord,
} from "@/lib/game/prompt-commit";
import {
  EffectModal,
  type EffectModalAction,
  type EffectModalChoice,
} from "./effect-modal";
import { NumberChoiceInput, NumberChoiceRow } from "./number-choice";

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
  /** The option cards of a "Choose one" prompt (OPT-1094). */
  option?: StagedOption | null;
}

/** What the modal needs from a "Choose one" prompt's option cards. */
export interface StagedOption {
  /** "select" (a cost choice) stages the pick for Confirm. */
  mode: "click" | "select";
  selectedId: string | null;
  confirm: () => void;
  clear: () => void;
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
  pick?: StagedPick | null
): EffectModalAction[] {
  switch (prompt.promptType) {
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
    case "REVEAL_TRIGGER":
      // Life Trigger: one click either way (§6.6). Declining adds the card
      // to hand without revealing it (rule 10-1-5-2).
      return bindPromptButtons(promptButtons({ kind: "life-trigger" }), {
        "Add to hand": () => onAction({ type: "REVEAL_TRIGGER", reveal: false }),
        Activate: () => onAction({ type: "REVEAL_TRIGGER", reveal: true }),
      });
    default:
      return [];
  }
}

/** Top or Bottom, Active or Rested: one click commits (§6.6). */
export function effectModalChoices(
  prompt: PromptOptions,
  onAction: (action: GameAction) => void
): EffectModalChoice[] {
  if (
    prompt.promptType !== "PLAYER_CHOICE" ||
    classifyPlayerChoice(prompt) !== "binary"
  ) {
    return [];
  }
  return prompt.choices.map((choice) => ({
    id: choice.id,
    label: choice.label,
    disabled: choice.disabled,
    onSelect: () => onAction({ type: "PLAYER_CHOICE", choiceId: choice.id }),
  }));
}

/** The values of a "Choose a number" prompt, in the worker's order. */
function numberOptions(prompt: PromptOptions) {
  if (
    prompt.promptType !== "PLAYER_CHOICE" ||
    classifyPlayerChoice(prompt) !== "number"
  ) {
    return null;
  }
  return prompt.choices.flatMap((choice) => {
    const value = choiceValue(choice.id);
    return value === null
      ? []
      : [{ id: choice.id, value, disabled: choice.disabled }];
  });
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
  option = null,
}: BoardEffectModalProps) {
  const source = effectModalSource(prompt);
  const origin = effectModalOrigin({
    prompt,
    cardDb,
    opponentSource: isOpponentCard(source?.instanceId, myIndex, me, opp),
    cost:
      ("actionLabel" in prompt && prompt.actionLabel === "Pay Cost") ||
      option?.mode === "select",
  });
  const costOption = option?.mode === "select" ? option : null;
  const isPick = prompt.promptType === "SELECT_TARGET" && !!pick;
  const numbers = numberOptions(prompt);
  const [typedValue, setTypedValue] = React.useState<number | null>(null);
  const useInput = !!numbers && numbers.length > MAX_NUMBER_BUTTONS;
  const choose = (id: string) =>
    onAction({ type: "PLAYER_CHOICE", choiceId: id });
  const typedChoice = useInput
    ? numbers.find((option) => option.value === typedValue && !option.disabled)
    : undefined;
  const confirmTyped = () => {
    if (typedChoice) choose(typedChoice.id);
  };
  let actions: EffectModalAction[];
  if (useInput) {
    actions = bindPromptButtons(
      [{ word: "Confirm", primary: true, disabled: !typedChoice }],
      { Confirm: confirmTyped }
    );
  } else if (costOption) {
    // "Choose a cost to pay": select an option card, then Confirm (§3).
    // The engine has no way to decline a cost choice, so no Skip.
    actions = bindPromptButtons(
      [
        {
          word: "Confirm",
          primary: true,
          disabled: costOption.selectedId === null,
        },
      ],
      { Confirm: costOption.confirm }
    );
  } else {
    // "Choose one between effects" commits on the card itself.
    actions = effectModalActions(prompt, onAction, pick);
  }

  let body: React.ReactNode = null;
  if (numbers && useInput) {
    body = (
      <NumberChoiceInput
        options={numbers}
        value={typedValue}
        onChange={setTypedValue}
        onSubmit={confirmTyped}
      />
    );
  } else if (numbers) {
    body = (
      <NumberChoiceRow
        options={numbers}
        onSelect={(option) => choose(option.id)}
      />
    );
  }

  return (
    <EffectModal
      cardDb={cardDb}
      source={source}
      origin={origin}
      headline={effectModalHeadline(prompt, cardDb)}
      effectText={effectModalEffectText(prompt)}
      helper={
        isPick && prompt.promptType === "SELECT_TARGET"
          ? pickHelperLine(prompt, me, opp)
          : undefined
      }
      actions={actions}
      choices={effectModalChoices(prompt, onAction)}
      body={body}
      hidden={hidden}
      onToggleHidden={onToggleHidden}
      reset={
        isPick && pick
          ? { onReset: pick.clear, disabled: pick.selectedCount === 0 }
          : costOption
            ? {
                onReset: costOption.clear,
                disabled: costOption.selectedId === null,
              }
            : undefined
      }
    />
  );
}
