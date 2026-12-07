import type { PlayerChoicePrompt } from "@shared/game-types";
import type { PlayerChoiceKind } from "./player-choice";

/**
 * Option cards for "Choose one" prompts (docs/design/PROMPT-SPEC.md §6.6):
 * a choice between effects, or between costs, shown as large cards in the
 * board center. Each card has an emblem, a short title and the option text.
 */
export interface ChoiceOption {
  /** The choice id to send, or null for an option the worker left out
   * because it cannot be chosen. */
  id: string | null;
  /** Emblem: the option's printed number, 1 to N. */
  emblem: string;
  title: string;
  /** The option's own words; omitted when they would repeat the title. */
  text?: string;
  disabled: boolean;
  /** Why a dimmed option cannot be chosen; shown in its tooltip. */
  reason?: string;
}

export const CHOOSE_ONE_HEADLINE = "Choose one of the following actions";
export const CHOOSE_COST_HEADLINE = "Choose a cost to pay";

/** The worker drops options that cannot be chosen and sends no reason, so
 * the client can only say that much (OPT-1094). */
export const UNAVAILABLE_REASON = "This option can't be chosen right now.";

const BULLET = /[•●]/;

/**
 * The bullet points of a "Choose one:" effect text, in printed order:
 * "[On Play] Choose one: • Draw 1 card. • K.O. up to 1 ..." gives two
 * options. Text after the last bullet's line ("Then, ...") is left out.
 */
export function choiceBullets(effectText: string | undefined): string[] {
  if (!effectText || !BULLET.test(effectText)) return [];
  const [, ...parts] = effectText.split(BULLET);
  return parts
    .map((part, index) => {
      const trimmed = part.trim();
      // The last bullet ends at its line break.
      return index === parts.length - 1
        ? (trimmed.split(/\n/)[0] ?? "").trim()
        : trimmed;
    })
    .filter((part) => part.length > 0);
}

/** Short title from an option's text: its first clause, up to ~32 chars. */
function titleFromText(text: string): string {
  const firstClause = text.split(/[.:;]/)[0]?.trim() || text;
  if (firstClause.length <= 32) return firstClause;
  const words = firstClause.split(/\s+/);
  let title = "";
  for (const word of words) {
    if ((title + " " + word).trim().length > 30) break;
    title = (title + " " + word).trim();
  }
  return `${title}…`;
}

function sameWords(a: string, b: string): boolean {
  const norm = (value: string) =>
    value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return norm(a) === norm(b);
}

/**
 * The option cards of a choose-one prompt. Choice ids are the option's
 * printed index ("0", "1", ...), and the worker leaves out options that
 * cannot be chosen; when the effect text lists every option as a bullet,
 * the missing ones come back dimmed in their printed place.
 */
export function choiceOptions(
  prompt: Pick<PlayerChoicePrompt, "choices" | "effectDescription">,
  kind: Extract<PlayerChoiceKind, "choose-effect" | "choose-cost">
): ChoiceOption[] {
  const byIndex = new Map(
    prompt.choices.map((choice) => [Number(choice.id), choice])
  );
  const highest = Math.max(...byIndex.keys());
  const bullets =
    kind === "choose-effect" ? choiceBullets(prompt.effectDescription) : [];
  const fromBullets = bullets.length > highest;

  if (fromBullets) {
    return bullets.map((text, index) => {
      const choice = byIndex.get(index);
      const label = choice?.label.trim();
      const title = label && label.length <= 40 ? label : titleFromText(text);
      const disabled = !choice || !!choice.disabled;
      return {
        id: choice ? choice.id : null,
        emblem: String(index + 1),
        title,
        text: sameWords(title, text) ? undefined : text,
        disabled,
        reason: disabled ? UNAVAILABLE_REASON : undefined,
      };
    });
  }

  // No bullets to read: the label is all there is, so it is the title, and
  // a long one keeps its full words in the text.
  return prompt.choices.map((choice, index) => {
    const label = choice.label.trim();
    const title = label.length <= 60 ? label : titleFromText(label);
    return {
      id: choice.id,
      emblem: String(index + 1),
      title,
      text: sameWords(title, label) ? undefined : label,
      disabled: !!choice.disabled,
      reason: choice.disabled ? UNAVAILABLE_REASON : undefined,
    };
  });
}
