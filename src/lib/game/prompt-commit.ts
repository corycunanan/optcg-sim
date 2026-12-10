import type { PromptOptions } from "@shared/game-types";
import { isGiveDonDragPrompt } from "./give-don-drag";

/**
 * One set of button words and one commit rule for every prompt
 * (docs/design/PROMPT-SPEC.md §3 and §4). Every prompt type that moves into
 * the effect modal asks these functions which buttons to show and how a
 * choice commits, so they all behave the same way.
 *
 * The commit rule: a single click commits only when nothing is spent and
 * nothing leaves a zone. Anything that pays a cost is staged first and
 * committed with Confirm. A drag onto a target commits on drop.
 */

/** Each word has one meaning. Cancel is not used in a game prompt. */
export type PromptButtonWord =
  | "Confirm"
  | "Activate"
  | "Skip"
  | "Pass"
  | "Back"
  | "Add to hand"
  /** Where the rest of a look goes (Prompt Spec §6.6): commits on click. */
  | "Top"
  | "Bottom";

/** Reset clears a staged selection. It sits outside the modal, under
 * "Look at board", so it is not one of the modal's button words. */
export const RESET_WORD = "Reset";

export type CommitMode = "click" | "confirm" | "drop";

/** The rows of the Prompt Spec §3 table. */
export type PromptInteraction =
  | "card-pick"
  | "don-pick"
  | "choose-cost"
  | "activate-with-cost"
  | "activate-no-cost"
  | "choose-effect"
  | "binary-choice"
  | "number-choice"
  | "life-trigger"
  | "counter-drag"
  | "don-drag"
  | "counter-click";

const COMMIT_BY_INTERACTION: Record<PromptInteraction, CommitMode> = {
  // Staged, then Confirm: something is spent or leaves a zone.
  "card-pick": "confirm",
  "don-pick": "confirm",
  "choose-cost": "confirm",
  "activate-with-cost": "confirm",
  "counter-click": "confirm",
  // One click: nothing is spent and nothing leaves a zone.
  "activate-no-cost": "click",
  "choose-effect": "click",
  "binary-choice": "click",
  "number-choice": "click",
  "life-trigger": "click",
  // A drag onto a target commits on drop.
  "counter-drag": "drop",
  "don-drag": "drop",
};

export function commitModeFor(interaction: PromptInteraction): CommitMode {
  return COMMIT_BY_INTERACTION[interaction];
}

/** Whether the interaction stages a selection, and so gets Reset. */
export function stagesSelection(interaction: PromptInteraction): boolean {
  return (
    interaction === "card-pick" ||
    interaction === "don-pick" ||
    interaction === "choose-cost" ||
    interaction === "activate-with-cost" ||
    interaction === "counter-click"
  );
}

export interface PromptButton {
  word: PromptButtonWord;
  /** The rightmost, filled button. */
  primary: boolean;
  disabled: boolean;
}

export type PromptButtonSpec =
  /** A pick of cards or DON!!: targets, costs, hidden-zone picks. */
  | {
      kind: "pick";
      countMin: number;
      countMax: number;
      /** Cards staged so far. */
      selectedCount: number;
      /** The staged selection satisfies every constraint of the prompt. */
      selectionLegal: boolean;
      /** The effect or cost is optional (rule 8-3-1-4): Skip declines it. */
      optional?: boolean;
      /** A later step of a multi-step prompt: Back returns to the step
       * before. */
      canGoBack?: boolean;
    }
  /** An optional effect with nothing to pick. */
  | { kind: "optional-effect" }
  /** A Life Trigger: Activate or add the card to hand. */
  | { kind: "life-trigger" }
  /** A battle step (Block Step, Counter Step): Confirm a staged choice, or
   * Pass to end the step. */
  | { kind: "battle-step"; selectionLegal: boolean };

/**
 * The buttons a prompt shows, left to right. The primary action is
 * rightmost; Skip, Pass, Back or "Add to hand" sit to its left.
 *
 * - A mandatory pick of an exact count shows Confirm only.
 * - Every "up to N" pick shows Skip beside Confirm (rule 4-8-1 allows 0).
 * - An optional effect or cost shows Skip.
 * - Confirm is disabled until the selection is legal, and always needs at
 *   least one card: choosing nothing is Skip, never an empty Confirm.
 */
export function promptButtons(spec: PromptButtonSpec): PromptButton[] {
  switch (spec.kind) {
    case "pick": {
      const buttons: PromptButton[] = [];
      if (spec.canGoBack) {
        buttons.push({ word: "Back", primary: false, disabled: false });
      }
      if (spec.countMin === 0 || spec.optional) {
        buttons.push({ word: "Skip", primary: false, disabled: false });
      }
      buttons.push({
        word: "Confirm",
        primary: true,
        disabled: !(spec.selectedCount >= 1 && spec.selectionLegal),
      });
      return buttons;
    }
    case "optional-effect":
      return [
        { word: "Skip", primary: false, disabled: false },
        { word: "Activate", primary: true, disabled: false },
      ];
    case "life-trigger":
      return [
        { word: "Add to hand", primary: false, disabled: false },
        { word: "Activate", primary: true, disabled: false },
      ];
    case "battle-step":
      return [
        { word: "Pass", primary: false, disabled: false },
        { word: "Confirm", primary: true, disabled: !spec.selectionLegal },
      ];
  }
}

/** Stable id for a button word: "confirm", "add-to-hand". */
export function promptButtonId(word: PromptButtonWord): string {
  return word.toLowerCase().replace(/\s+/g, "-");
}

/** Cards and zones that take part in an on-board or hand pick. */
export const PICK_TARGET = "[data-target-selection]";

/** Elements where Enter already means something else: typing, or pressing
 * a focused control (which would fire it twice). */
const ENTER_OWNERS =
  "input, textarea, select, button, a[href], [role='button'], [contenteditable='true']";

/**
 * Whether an Enter keypress should commit the prompt's Confirm. Enter is the
 * Confirm shortcut only while Confirm is shown and enabled, and never while
 * focus is on something that handles Enter itself (the chat input, a
 * button).
 */
export function enterConfirms(
  event: Pick<
    KeyboardEvent,
    | "key"
    | "repeat"
    | "isComposing"
    | "target"
    | "altKey"
    | "ctrlKey"
    | "metaKey"
    | "shiftKey"
  >,
  buttons: readonly PromptButton[]
): boolean {
  if (event.key !== "Enter" || event.repeat || event.isComposing) return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return false;
  }
  const confirm = buttons.find((button) => button.word === "Confirm");
  if (!confirm || confirm.disabled) return false;
  const target = event.target as Element | null;
  const owner =
    target && typeof target.closest === "function"
      ? target.closest(ENTER_OWNERS)
      : null;
  // A focused pick target (a card the player just clicked) is a role=button,
  // but Enter there means Confirm while Confirm is enabled (OPT-1111). It
  // falls back to toggling the card when Confirm is disabled.
  if (owner && !owner.matches(PICK_TARGET)) return false;
  return true;
}

/** Elements where the player is typing (chat): a prompt never takes focus
 * from them (OPT-1114). */
export const TEXT_ENTRY =
  "input, textarea, select, [contenteditable=''], [contenteditable='true']";

export function isTextEntry(element: Element | null | undefined): boolean {
  return !!element && typeof element.closest === "function"
    ? !!element.closest(TEXT_ENTRY)
    : false;
}

/** What a screen reader hears once when a prompt opens: "Character effect,
 * Cost: Choose up to 1 of your opponent's Characters". */
export function promptAnnouncement(
  origin: { label: string; cost: boolean },
  headline: string
): string {
  return `${origin.label}${origin.cost ? ", Cost" : ""}: ${headline}`;
}

/** Prompt types the player answers by dragging on the board, so the drag
 * layer stays on while they are open (OPT-1112). REDISTRIBUTE_DON moves
 * given DON!! by drag. Other prompts lock every board drag. */
const PROMPTS_ANSWERED_BY_DRAG: ReadonlySet<PromptOptions["promptType"]> =
  new Set<PromptOptions["promptType"]>(["REDISTRIBUTE_DON"]);

/** REDISTRIBUTE_DON, and a give-DON!! recipient pick of one DON!! to one
 * card (OPT-1121). Their own gates decide which drags they offer. */
export function isPromptAnsweredByDrag(
  prompt: PromptOptions | null | undefined
): boolean {
  return (
    !!prompt &&
    (PROMPTS_ANSWERED_BY_DRAG.has(prompt.promptType) ||
      isGiveDonDragPrompt(prompt))
  );
}
