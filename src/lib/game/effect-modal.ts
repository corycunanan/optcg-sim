import type {
  CardDb,
  CardInstance,
  PlayerState,
  PromptCopy,
  PromptOptions,
  PromptSourceCard,
  SelectTargetPrompt,
} from "@shared/game-types";
import type { AggregateTotal } from "./target-selection";
import {
  buttonChoiceCopy,
  classifyPlayerChoice,
  type PlayerChoiceKind,
} from "./player-choice";
import { CHOOSE_COST_HEADLINE, CHOOSE_ONE_HEADLINE } from "./choice-options";
import { triggerOrderOf } from "./trigger-order";

/**
 * Presentation rules for the top-center effect modal
 * (docs/design/PROMPT-SPEC.md §2 and §5). Pure functions so every prompt type
 * that moves into the modal reads its eyebrow and headline the same way.
 */

/** Prompt types that render in the top-center effect modal today. The rest
 * keep their legacy UI until their tickets move them (Prompt Spec, "Today on
 * main"). */
const EFFECT_MODAL_PROMPT_TYPES: ReadonlySet<PromptOptions["promptType"]> =
  new Set<PromptOptions["promptType"]>(["OPTIONAL_EFFECT", "REVEAL_TRIGGER"]);

/** `PLAYER_CHOICE` kinds answered in the modal (OPT-777). */
const EFFECT_MODAL_CHOICE_KINDS: ReadonlySet<PlayerChoiceKind> = new Set<
  PlayerChoiceKind
>(["binary", "number", "choose-effect", "choose-cost"]);

export function usesEffectModal(
  prompt: PromptOptions | null | undefined
): boolean {
  if (!prompt) return false;
  if (prompt.promptType === "PLAYER_CHOICE") {
    const kind = classifyPlayerChoice(prompt);
    // The "Activate an effect?" row needs the worker's per-effect details
    // (OPT-1108); without them the ordering keeps the old dialog.
    if (kind === "trigger-order") return !!triggerOrderOf(prompt);
    return EFFECT_MODAL_CHOICE_KINDS.has(kind);
  }
  return EFFECT_MODAL_PROMPT_TYPES.has(prompt.promptType);
}

export interface EffectModalOrigin {
  /** "Character effect", "Opponent's Leader effect", "Battle". */
  label: string;
  /** The source card belongs to the opponent: the label reads in red. */
  opponent: boolean;
  /** A cost step: " · Cost" follows the label in gold. */
  cost: boolean;
}

const ORIGIN_BY_CARD_TYPE: Record<string, string> = {
  Leader: "Leader effect",
  Character: "Character effect",
  Event: "Event effect",
  Stage: "Stage effect",
};

function zoneCards(player: PlayerState | null): CardInstance[] {
  if (!player) return [];
  return [
    player.leader,
    ...player.characters,
    player.stage,
    ...player.hand,
    ...player.trash,
    ...player.life,
    ...player.removedFromGame,
  ].filter((card): card is CardInstance => !!card);
}

/** Whether the card instance is controlled by the opponent of `myIndex`. A
 * card neither player can see (or no seat, as for spectators) reads as the
 * viewer's own. */
export function isOpponentCard(
  instanceId: string | undefined,
  myIndex: 0 | 1 | null,
  me: PlayerState | null,
  opp: PlayerState | null
): boolean {
  if (!instanceId || myIndex === null) return false;
  const card = [...zoneCards(me), ...zoneCards(opp)].find(
    (candidate) => candidate.instanceId === instanceId
  );
  return !!card && card.controller !== myIndex;
}

/**
 * The origin label after the card name and ID (§5): the source card's type,
 * "Trigger effect" for a Life Trigger, "Battle" with no source card, and the
 * opponent's cards prefixed "Opponent's".
 */
export function effectModalOrigin({
  prompt,
  cardDb,
  opponentSource,
  cost = false,
}: {
  prompt: PromptOptions;
  cardDb: CardDb;
  opponentSource: boolean;
  cost?: boolean;
}): EffectModalOrigin {
  // The worker's label (OPT-1075) wins; a prompt from a state saved before it
  // falls back to the card type.
  const sent = promptCopyOf(prompt).originLabel;
  const sentCost = !!sent?.endsWith(" · Cost");
  const sentBase = sent?.replace(/ · Cost$/, "");
  if (sentBase === "Battle") {
    return { label: "Battle", opponent: false, cost: cost || sentCost };
  }
  const source = effectModalSource(prompt);
  if (!source) return { label: "Battle", opponent: false, cost };
  if (sentCost) cost = true;
  const base =
    sentBase ??
    (prompt.promptType === "REVEAL_TRIGGER"
      ? "Trigger effect"
      : (ORIGIN_BY_CARD_TYPE[cardDb[source.cardId]?.type ?? ""] ??
        "Card effect"));
  if (!opponentSource) {
    return { label: base, opponent: false, cost };
  }
  return {
    label: `Opponent's ${base === "Card effect" ? "card effect" : base}`,
    opponent: true,
    cost,
  };
}

/** The card whose effect is asking, if the prompt names one. */
export function effectModalSource(
  prompt: PromptOptions
): (Pick<PromptSourceCard, "cardId"> & { instanceId?: string }) | null {
  if ("sourceCard" in prompt && prompt.sourceCard) return prompt.sourceCard;
  if (
    prompt.promptType === "OPTIONAL_EFFECT" ||
    prompt.promptType === "REVEAL_TRIGGER"
  ) {
    const card = prompt.cards?.[0];
    return card ? { cardId: card.cardId, instanceId: card.instanceId } : null;
  }
  return null;
}

/** The worker-written copy a prompt carries (OPT-1075), if any. */
export function promptCopyOf(prompt: PromptOptions): PromptCopy {
  return "headline" in prompt || "originLabel" in prompt || "helperLine" in prompt
    ? (prompt as PromptCopy)
    : {};
}

/**
 * The worker's headline when it says what the pick does, not when it only
 * repeats the printed effect text (the worker's fallback when it cannot
 * generate one). The look-at-top keep step uses it over its own "Choose a
 * card to keep" (OPT-1125).
 */
export function generatedPickHeadline(
  prompt: Pick<PromptCopy, "headline"> & { effectDescription?: string }
): string | undefined {
  const sent = prompt.headline?.trim();
  if (!sent) return undefined;
  const printed = prompt.effectDescription?.trim().replace(/\.$/, "");
  if (printed && sent === printed.replace(/\bKO\b/g, "K.O.")) return undefined;
  if (sent.includes("[") || sent.includes(":")) return undefined;
  return sent;
}

/**
 * One-line headline (§5): what the player is choosing, sentence case. The
 * worker writes it (OPT-1075); the per-type lines below cover a prompt from a
 * state saved before that. Two-button and number choices keep their own
 * button copy, which words the buttons and the headline together.
 */
export function effectModalHeadline(
  prompt: PromptOptions,
  cardDb?: CardDb
): string {
  const sent = promptCopyOf(prompt).headline?.trim();
  if (sent) {
    const kind =
      prompt.promptType === "PLAYER_CHOICE" ? classifyPlayerChoice(prompt) : null;
    if (kind !== "binary" && kind !== "number") return sent;
    // An engine instruction ("Choose top or bottom of …") gets the worker's
    // copy-doc wording (OPT-1125); effect text keeps the button copy's line.
    if (
      prompt.promptType === "PLAYER_CHOICE" &&
      kind === "binary" &&
      buttonChoiceCopy(prompt, kind).effectText === undefined
    ) {
      return sent;
    }
  }
  switch (prompt.promptType) {
    case "OPTIONAL_EFFECT":
      return "Activate this effect?";
    case "REVEAL_TRIGGER": {
      const source = effectModalSource(prompt);
      const name = source ? cardDb?.[source.cardId]?.name : undefined;
      return name ? `Activate ${name}'s Trigger?` : "Activate this Trigger?";
    }
    case "PLAYER_CHOICE": {
      const kind = classifyPlayerChoice(prompt);
      if (kind === "binary" || kind === "number") {
        return buttonChoiceCopy(prompt, kind).headline;
      }
      if (kind === "choose-effect") return CHOOSE_ONE_HEADLINE;
      if (kind === "choose-cost") return CHOOSE_COST_HEADLINE;
      return "Choose an option";
    }
    case "SELECT_TARGET": {
      const instruction = prompt.instruction?.trim().replace(/\.$/, "");
      return (
        instruction ||
        `Select ${pickCountText(prompt.countMin, prompt.countMax)}`
      );
    }
    default:
      return "Choose an option";
  }
}

/**
 * A pick's headline when the helper line under it would repeat it: with no
 * headline from the worker and no instruction, the fallback "Select up to 3"
 * sat over "Select up to 3 from your Characters" (OPT-1122). The helper line
 * keeps the count and the zone, so the headline drops both.
 */
export function distinctPickHeadline(
  headline: string,
  helper: string | undefined,
  countMax: number
): string {
  if (!helper || !helper.startsWith(`${headline} `)) return headline;
  return countMax === 1 ? "Select a card" : "Select cards";
}

/** "1", "2", "up to 2", "1 to 3" (§5). */
export function pickCountText(countMin: number, countMax: number): string {
  if (countMin === countMax) return String(countMax);
  if (countMin === 0) return `up to ${countMax}`;
  return `${countMin} to ${countMax}`;
}

type FieldZone =
  | "hand"
  | "Leader"
  | "Characters"
  | "Stage"
  | "DON!! cards"
  | "given DON!! cards";
const FIELD_ZONE_ORDER: FieldZone[] = [
  "hand",
  "Leader",
  "Characters",
  "Stage",
  "DON!! cards",
  "given DON!! cards",
];

function fieldZoneOf(
  player: PlayerState | null,
  instanceId: string
): FieldZone | null {
  if (!player) return null;
  if (player.leader?.instanceId === instanceId) return "Leader";
  if (player.characters.some((card) => card?.instanceId === instanceId)) {
    return "Characters";
  }
  if (player.stage?.instanceId === instanceId) return "Stage";
  if (player.donCostArea.some((don) => don.instanceId === instanceId)) {
    return "DON!! cards";
  }
  if (
    [player.leader, ...player.characters].some((card) =>
      card?.attachedDon?.some((don) => don.instanceId === instanceId)
    )
  ) {
    return "given DON!! cards";
  }
  if (player.hand.some((card) => card.instanceId === instanceId)) {
    return "hand";
  }
  return null;
}

function joinZones(zones: FieldZone[]): string {
  const ordered = FIELD_ZONE_ORDER.filter((zone) => zones.includes(zone));
  if (ordered.length <= 1) return ordered[0] ?? "cards";
  return `${ordered.slice(0, -1).join(", ")} or ${ordered.at(-1)}`;
}

/**
 * Helper line of an on-board pick (§5): "Select up to 1 from your opponent's
 * Characters". The zone is read from where the offered cards sit; `me` is
 * the viewer, `opp` the other player.
 */
export function pickHelperLine(
  prompt: Pick<SelectTargetPrompt, "countMin" | "countMax" | "validTargets">,
  me: PlayerState | null,
  opp: PlayerState | null
): string {
  const own = new Set<FieldZone>();
  const theirs = new Set<FieldZone>();
  for (const id of prompt.validTargets) {
    const mine = fieldZoneOf(me, id);
    if (mine) own.add(mine);
    const other = fieldZoneOf(opp, id);
    if (other) theirs.add(other);
  }
  const count = pickCountText(prompt.countMin, prompt.countMax);
  let from: string;
  if (own.size > 0 && theirs.size === 0) {
    from = `your ${joinZones([...own])}`;
  } else if (theirs.size > 0 && own.size === 0) {
    from = `your opponent's ${joinZones([...theirs])}`;
  } else if (own.size > 0) {
    from = `${joinZones([...own, ...theirs])} on the field`;
  } else {
    from = "the field";
  }
  return `Select ${count} from ${from}`;
}

const TOTAL_NUMBER = new Intl.NumberFormat("en-US");

/**
 * The running total shown after the helper line on a pick with a total
 * limit (OPT-1113): "Total power: 3,000/4,000" (Cory's wording, 2026-12-07).
 * Every limit kind reads the same; the met/unmet styling carries the rest.
 */
export function aggregateTotalText(total: AggregateTotal): string {
  const current = TOTAL_NUMBER.format(total.current);
  const limit = TOTAL_NUMBER.format(total.limit);
  return `Total ${total.property}: ${current}/${limit}`;
}

/**
 * The full effect text the modal opens on hover or focus. Button choices
 * whose worker sentence became the headline carry no effect text of their
 * own (§6.6).
 */
export function effectModalEffectText(
  prompt: PromptOptions
): string | undefined {
  if (prompt.promptType === "PLAYER_CHOICE") {
    const kind = classifyPlayerChoice(prompt);
    if (kind === "binary" || kind === "number") {
      return buttonChoiceCopy(prompt, kind).effectText;
    }
    // A cost choice's sentence is the headline itself.
    if (kind === "choose-cost") return undefined;
  }
  const text =
    "effectDescription" in prompt ? prompt.effectDescription : undefined;
  return text?.trim() ? text : undefined;
}
