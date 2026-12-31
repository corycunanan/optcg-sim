import type { CardData } from "@shared/game-types";
import { z } from "zod";
import { toTooltipCard } from "@/lib/cards/tooltip-card";
import { prisma } from "@/lib/db";
import {
  describeDeckProblems,
  type DeckProblem,
} from "@/lib/deck-builder/deck-problems";
import type { TestDeckOrder } from "@/lib/deck-builder/state";
import { CARD_SELECT } from "@/lib/decks/card-select";
import { validateStoredDeck, type DeckRuleCard } from "@/lib/decks/playable";

/** One card of a deck with everything the read-only page shows about it. */
export interface DeckPageCard {
  cardId: string;
  name: string;
  type: string;
  cost: number | null;
  quantity: number;
  /** The art saved in the deck, else the card's own. */
  imageUrl: string;
  tooltip: CardData;
}

export interface DeckPageData {
  id: string;
  name: string;
  totalCards: number;
  problems: DeckProblem[];
  leader: DeckPageCard;
  /** Characters, Events, Stages, each by cost and then name. */
  cards: DeckPageCard[];
  sleeveUrl: string | null;
  donArtUrl: string | null;
  donBackUrl: string | null;
  testOrder: TestDeckOrder | null;
}

const TYPE_ORDER = ["Character", "Event", "Stage"];

const testOrderSchema = z
  .object({ life: z.array(z.string()), hand: z.array(z.string()) })
  .nullable()
  .catch(null);

function toPageCard(
  card: DeckRuleCard,
  quantity: number,
  artUrl: string | null
): DeckPageCard {
  return {
    cardId: card.id,
    name: card.name,
    type: card.type,
    cost: card.cost,
    quantity,
    imageUrl: artUrl ?? card.imageUrl,
    // Named fields only: a card row also carries its whole effect schema.
    tooltip: toTooltipCard({
      id: card.id,
      name: card.name,
      type: card.type as CardData["type"],
      color: card.color,
      cost: card.cost,
      power: card.power,
      counter: card.counter,
      life: card.life,
      attribute: card.attribute,
      traits: card.traits,
      effectText: card.effectText,
      triggerText: card.triggerText,
      imageUrl: card.imageUrl,
    }),
  };
}

function typeRank(type: string) {
  const rank = TYPE_ORDER.indexOf(type);
  return rank === -1 ? TYPE_ORDER.length : rank;
}

function byTypeCostName(a: DeckPageCard, b: DeckPageCard) {
  return (
    typeRank(a.type) - typeRank(b.type) ||
    (a.cost ?? 0) - (b.cost ?? 0) ||
    a.name.localeCompare(b.name, "en") ||
    a.cardId.localeCompare(b.cardId, "en")
  );
}

/** The deck for its read-only page, or null when it isn't this user's. */
export async function getDeckPage(
  userId: string,
  deckId: string
): Promise<DeckPageData | null> {
  const deck = await prisma.deck.findFirst({
    where: { id: deckId, userId },
    relationLoadStrategy: "join",
    include: {
      leader: { select: CARD_SELECT },
      cards: { include: { card: { select: CARD_SELECT } } },
    },
  });
  if (!deck) return null;

  const cardById = new Map<string, DeckRuleCard>([
    [deck.leader.id, deck.leader],
    ...deck.cards.map(({ card }) => [card.id, card] as const),
  ]);
  const validation = validateStoredDeck(deck, cardById);

  return {
    id: deck.id,
    name: deck.name,
    totalCards: validation.stats.totalCards,
    problems: describeDeckProblems(validation, {
      leader: deck.leader,
      cards: deck.cards,
    }),
    leader: toPageCard(deck.leader, 1, deck.leaderArtUrl),
    cards: deck.cards
      .map((row) => toPageCard(row.card, row.quantity, row.selectedArtUrl))
      .sort(byTypeCostName),
    sleeveUrl: deck.sleeveUrl,
    donArtUrl: deck.donArtUrl,
    donBackUrl: deck.donBackUrl,
    testOrder: testOrderSchema.parse(deck.testOrder),
  };
}
