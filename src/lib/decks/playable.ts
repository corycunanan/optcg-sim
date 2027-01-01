import type { Card } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { CARD_SELECT } from "@/lib/decks/card-select";
import {
  validateDeck,
  type DeckCard,
  type DeckLeader,
  type DeckValidation,
  type ValidationResult,
} from "@/lib/deck-builder/validation";

export const DECK_INVALID_CODE = "DECK_INVALID";

/** Card fields the deck rules read; `CARD_SELECT` loads exactly these. */
export type DeckRuleCard = Pick<Card, keyof typeof CARD_SELECT>;

type DeckCardRow = {
  cardId: string;
  quantity: number;
  selectedArtUrl: string | null;
};

type PlayableDeck = {
  id: string;
  userId: string;
  name: string;
  leaderId: string;
  leaderArtUrl: string | null;
  sleeveUrl: string | null;
  donArtUrl: string | null;
  donBackUrl: string | null;
  testOrder: unknown;
  format: string;
  cards: Array<DeckCardRow & { card: Card }>;
};

export type PlayableDeckInvalidDetail = Pick<
  ValidationResult,
  "id" | "rule" | "message" | "severity" | "passed" | "cardIds"
>;

export class DeckNotFoundError extends Error {
  constructor() {
    super("Deck not found");
    this.name = "DeckNotFoundError";
  }
}

export class DeckInvalidError extends Error {
  readonly code = DECK_INVALID_CODE;
  readonly details: PlayableDeckInvalidDetail[];
  readonly validation: DeckValidation;

  constructor(validation: DeckValidation) {
    super("Deck is not playable");
    this.name = "DeckInvalidError";
    this.validation = validation;
    this.details = validation.results.filter(
      (result) => !result.passed && result.severity === "error"
    );
  }
}

export function toRuleCard(card: DeckRuleCard): DeckCard["card"] {
  return {
    id: card.id,
    name: card.name,
    color: card.color,
    type: card.type,
    cost: card.cost,
    power: card.power,
    counter: card.counter,
    attribute: card.attribute,
    effectText: card.effectText,
    triggerText: card.triggerText,
    imageUrl: card.imageUrl,
    banStatus: card.banStatus,
    blockNumber: card.blockNumber,
    traits: card.traits,
    rarity: card.rarity,
    effectSchema: card.effectSchema,
  };
}

export function toRuleLeader(card: DeckRuleCard): DeckLeader {
  return {
    id: card.id,
    name: card.name,
    color: card.color,
    type: card.type,
    life: card.life,
    power: card.power,
    imageUrl: card.imageUrl,
    banStatus: card.banStatus,
    traits: card.traits,
    effectText: card.effectText,
    effectSchema: card.effectSchema,
  };
}

function failedResult(
  id: string,
  rule: string,
  message: string,
  cardIds?: string[]
): ValidationResult {
  return {
    id,
    rule,
    message,
    severity: "error",
    passed: false,
    ...(cardIds?.length ? { cardIds } : {}),
  };
}

/**
 * Full rule check for a deck as stored. `cardById` must hold every card the
 * deck names; ones it doesn't are reported as missing.
 */
export function validateStoredDeck(
  deck: {
    leaderId: string;
    cards: readonly { cardId: string; quantity: number }[];
  },
  cardById: ReadonlyMap<string, DeckRuleCard>
): DeckValidation {
  const leaderCard = cardById.get(deck.leaderId);
  const leader =
    leaderCard?.type === "Leader" ? toRuleLeader(leaderCard) : null;
  const validationCards = deck.cards.flatMap((deckCard) => {
    const card = cardById.get(deckCard.cardId);
    return card
      ? [
          {
            cardId: deckCard.cardId,
            quantity: deckCard.quantity,
            card: toRuleCard(card),
          },
        ]
      : [];
  });
  const validation = validateDeck(leader, validationCards);
  const results = [...validation.results];

  if (leaderCard && leaderCard.type !== "Leader") {
    results.push(
      failedResult(
        "leader-type",
        "Leader",
        `${leaderCard.name} is not a Leader card`,
        [leaderCard.id]
      )
    );
  }

  const missingCardIds = deck.cards
    .map((deckCard) => deckCard.cardId)
    .filter((cardId) => !cardById.has(cardId));
  if (missingCardIds.length > 0) {
    results.push(
      failedResult(
        "missing-card",
        "Card IDs",
        `${missingCardIds.length} card ID(s) could not be found`,
        missingCardIds
      )
    );
  }

  return {
    ...validation,
    results,
    isValid: results.every(
      (result) => result.passed || result.severity === "warning"
    ),
  };
}

export async function requirePlayableDeck(
  deckId: string,
  userId: string
): Promise<{ deck: PlayableDeck; leader: Card; validation: DeckValidation }> {
  const deck = await prisma.deck.findFirst({
    where: { id: deckId, userId },
    select: {
      id: true,
      userId: true,
      name: true,
      leaderId: true,
      leaderArtUrl: true,
      sleeveUrl: true,
      donArtUrl: true,
      donBackUrl: true,
      testOrder: true,
      format: true,
      cards: {
        select: {
          cardId: true,
          quantity: true,
          selectedArtUrl: true,
        },
      },
    },
  });

  if (!deck) {
    throw new DeckNotFoundError();
  }

  const requestedCardIds = [
    deck.leaderId,
    ...deck.cards.map((deckCard) => deckCard.cardId),
  ];
  const cards = await prisma.card.findMany({
    where: { id: { in: [...new Set(requestedCardIds)] } },
  });
  const cardById = new Map(cards.map((card) => [card.id, card]));

  const leaderCard = cardById.get(deck.leaderId);
  const fullValidation = validateStoredDeck(deck, cardById);

  if (!fullValidation.isValid || !leaderCard || leaderCard.type !== "Leader") {
    throw new DeckInvalidError(fullValidation);
  }

  return {
    deck: {
      ...deck,
      cards: deck.cards.map((deckCard) => {
        const card = cardById.get(deckCard.cardId);
        if (!card) {
          throw new Error(
            `Validated card missing from lookup: ${deckCard.cardId}`
          );
        }
        return { ...deckCard, card };
      }),
    },
    leader: leaderCard,
    validation: fullValidation,
  };
}
