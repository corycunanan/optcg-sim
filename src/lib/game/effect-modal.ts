import type {
  CardDb,
  CardInstance,
  PlayerState,
  PromptOptions,
  PromptSourceCard,
} from "@shared/game-types";

/**
 * Presentation rules for the top-center effect modal
 * (docs/design/PROMPT-SPEC.md §2 and §5). Pure functions so every prompt type
 * that moves into the modal reads its eyebrow and headline the same way.
 */

/** Prompt types that render in the top-center effect modal today. The rest
 * keep their legacy UI until their tickets move them (Prompt Spec, "Today on
 * main"). */
const EFFECT_MODAL_PROMPT_TYPES: ReadonlySet<PromptOptions["promptType"]> =
  new Set<PromptOptions["promptType"]>(["OPTIONAL_EFFECT"]);

export function usesEffectModal(
  prompt: PromptOptions | null | undefined
): boolean {
  return !!prompt && EFFECT_MODAL_PROMPT_TYPES.has(prompt.promptType);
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
  const source = effectModalSource(prompt);
  if (!source) return { label: "Battle", opponent: false, cost };
  const base =
    prompt.promptType === "REVEAL_TRIGGER"
      ? "Trigger effect"
      : (ORIGIN_BY_CARD_TYPE[cardDb[source.cardId]?.type ?? ""] ??
        "Card effect");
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
  if (prompt.promptType === "OPTIONAL_EFFECT") {
    const card = prompt.cards?.[0];
    return card ? { cardId: card.cardId, instanceId: card.instanceId } : null;
  }
  return null;
}

/**
 * One-line headline (§5): what the player is choosing, sentence case. The
 * worker does not send headline copy yet, so each prompt type has a plain
 * fallback here; the copy ticket replaces these with worker-provided lines.
 */
export function effectModalHeadline(prompt: PromptOptions): string {
  switch (prompt.promptType) {
    case "OPTIONAL_EFFECT":
      return "Activate this effect?";
    default:
      return "Choose an option";
  }
}
