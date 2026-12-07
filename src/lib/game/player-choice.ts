import type { PlayerChoicePrompt } from "@shared/game-types";

/**
 * Which presentation a `PLAYER_CHOICE` prompt takes (docs/design/PROMPT-SPEC.md
 * §6.5 and §6.6). The worker sends every one of these as a plain list of
 * `{ id, label }` choices, so the kind is read from the shapes the engine
 * emits: the choice ids it mints and the fixed prompt sentences it writes.
 *
 * - `binary`: Top or Bottom, Active or Rested. Two buttons in the modal.
 * - `number`: CHOOSE_VALUE (`choose-value:N`). One button per value.
 * - `choose-effect`: a CHOICE action's branches. Option cards, click commits.
 * - `choose-cost`: CHOOSE_ONE_COST or a branching cost. Option cards,
 *   select then Confirm.
 * - `trigger-order`: two or more effects fired by one event.
 * - `legacy`: everything that keeps the centered dialog for now: DON!!
 *   returns and rests (Track 8), end-of-turn and replacement ordering.
 */
export type PlayerChoiceKind =
  | "binary"
  | "number"
  | "choose-effect"
  | "choose-cost"
  | "trigger-order"
  | "legacy";

/** Prompt sentences the engine writes for cost choices
 * (workers/game/src/engine/effect-resolver/cost/orchestrator.ts). */
export const CHOOSE_COST_DESCRIPTIONS: ReadonlySet<string> = new Set([
  "Choose a cost to pay",
  "Select how to pay the cost",
]);

/** The trigger-ordering prompt sentence
 * (workers/game/src/engine/trigger-ordering.ts). */
export const TRIGGER_ORDER_DESCRIPTION = "Choose which effect to activate first";

const BINARY_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["top", "bottom"],
  ["active", "rested"],
];

const CHOOSE_VALUE_ID = /^choose-value:(-?\d+)$/;

type ChoicePromptShape = Pick<
  PlayerChoicePrompt,
  | "choices"
  | "effectDescription"
  | "source"
  | "donReturn"
  | "donIdentityReturn"
  | "confirmOrSkip"
>;

function isBinary(choices: PlayerChoicePrompt["choices"]): boolean {
  if (choices.length !== 2) return false;
  const labels = choices.map((choice) => choice.label.trim().toLowerCase());
  return BINARY_PAIRS.some(
    ([a, b]) => labels[0] === a && labels[1] === b
  );
}

export function classifyPlayerChoice(
  prompt: ChoicePromptShape
): PlayerChoiceKind {
  const { choices } = prompt;
  if (prompt.source === "PREGAME") return "legacy";
  if (prompt.donReturn || prompt.donIdentityReturn) return "legacy";
  if (choices.length === 0) return "legacy";
  if (isBinary(choices)) return "binary";
  if (choices.every((choice) => CHOOSE_VALUE_ID.test(choice.id))) {
    return "number";
  }
  const description = prompt.effectDescription.trim();
  if (description === TRIGGER_ORDER_DESCRIPTION) return "trigger-order";
  const numericIds = choices.every((choice) => /^\d+$/.test(choice.id));
  if (!numericIds || prompt.confirmOrSkip) return "legacy";
  if (CHOOSE_COST_DESCRIPTIONS.has(description)) return "choose-cost";
  return "choose-effect";
}

/** The value of a `choose-value:N` choice. */
export function choiceValue(choiceId: string): number | null {
  const match = CHOOSE_VALUE_ID.exec(choiceId);
  return match ? Number(match[1]) : null;
}

/** A number choice with more values than this uses a number input with
 * Confirm instead of one button per value (OPT-777). */
export const MAX_NUMBER_BUTTONS = 11;

/**
 * Headline and effect text of a button choice (§5, §6.6). The engine writes
 * either a short instruction ("Play Nami as Active or Rested?", "Choose top
 * or bottom of your Life cards to add to your hand") or, for effect-driven
 * choices, the source effect's own text. An instruction becomes the
 * headline; effect text stays effect text under a plain headline.
 */
export function buttonChoiceCopy(
  prompt: Pick<PlayerChoicePrompt, "choices" | "effectDescription">,
  kind: "binary" | "number"
): { headline: string; effectText?: string } {
  const description = prompt.effectDescription.trim();
  const instruction =
    /^(choose|play|select|place)\b/i.test(description) &&
    !description.includes("[") &&
    description.length <= 90;
  if (instruction && description) {
    return { headline: description.replace(/[.?]$/, "") };
  }
  const effectText = description || undefined;
  if (kind === "number") {
    return {
      headline: /choose a cost/i.test(description)
        ? "Choose a cost"
        : "Choose a number",
      effectText,
    };
  }
  const labels = prompt.choices.map((choice) => choice.label.toLowerCase());
  return {
    headline: labels.includes("active")
      ? "Play as Active or Rested"
      : "Choose the top or bottom",
    effectText,
  };
}
