/**
 * Changing one card in a deck, and finding the decks a card is in or could go
 * in (OPT-1138). Used by the Add to deck menu, which saves one copy at a time.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  canDeckUseCard,
  checkCardAddition,
  maxCopiesInDeck,
  type CardAdditionRefusal,
} from "@/lib/deck-builder/add-card";
import { CARD_SELECT } from "@/lib/decks/card-select";
import { collectDeckColors } from "@/lib/decks/colors";
import { lockOwnedDeck } from "@/lib/decks/deck-lock";
import { toRuleCard, toRuleLeader } from "@/lib/decks/playable";

export interface DeckCardChange {
  deckId: string;
  cardId: string;
  copies: number;
  selectedArtUrl: string | null;
  totalCards: number;
  updatedAt: Date;
}

export type DeckCardChangeResult =
  | { ok: true; change: DeckCardChange }
  | { ok: false; status: 404; message: string }
  | { ok: false; status: 400; message: string }
  | { ok: false; status: 422; message: string; reason: CardAdditionRefusal };

const DECK_NOT_FOUND = {
  ok: false,
  status: 404,
  message: "Deck not found",
} as const;
const CARD_NOT_FOUND = {
  ok: false,
  status: 404,
  message: "Card not found",
} as const;

const DECK_ROWS_SELECT = {
  leader: { select: CARD_SELECT },
  testOrder: true,
  cards: {
    select: {
      cardId: true,
      quantity: true,
      selectedArtUrl: true,
      card: { select: { name: true } },
    },
  },
} satisfies Prisma.DeckSelect;

function countCards(rows: readonly { quantity: number }[]): number {
  return rows.reduce((sum, row) => sum + row.quantity, 0);
}

/** Copies of `cardId` a saved test order deals, across Life and hand. */
function testOrderCopies(testOrder: unknown, cardId: string): number {
  if (typeof testOrder !== "object" || testOrder === null) return 0;
  return Object.values(testOrder)
    .flat()
    .filter((id) => id === cardId).length;
}

/**
 * Adds one copy. `artUrl` applies only when the card is new to the deck; a card
 * already there keeps the art it has.
 */
export async function addCardCopy(
  userId: string,
  deckId: string,
  cardId: string,
  artUrl: string | null,
  rules: { allowBanned?: boolean } = {}
): Promise<DeckCardChangeResult> {
  return prisma.$transaction(async (tx) => {
    if (!(await lockOwnedDeck(tx, deckId, userId))) return DECK_NOT_FOUND;

    const card = await tx.card.findUnique({
      where: { id: cardId },
      select: { ...CARD_SELECT, artVariants: { select: { imageUrl: true } } },
    });
    if (!card) return CARD_NOT_FOUND;

    // The base image is stored as null, like the deck builder does.
    const selectedArtUrl = artUrl === card.imageUrl ? null : artUrl;
    if (
      selectedArtUrl !== null &&
      !card.artVariants.some(({ imageUrl }) => imageUrl === selectedArtUrl)
    ) {
      return {
        ok: false,
        status: 400,
        message: "That art doesn't belong to this card",
      };
    }

    const deck = await tx.deck.findUniqueOrThrow({
      where: { id: deckId },
      select: DECK_ROWS_SELECT,
    });
    const check = checkCardAddition(
      toRuleLeader(deck.leader),
      deck.cards,
      toRuleCard(card),
      rules
    );
    if (!check.allowed) {
      return {
        ok: false,
        status: 422,
        message: check.message,
        reason: check.reason,
      };
    }

    const row = await tx.deckCard.upsert({
      where: { deckId_cardId: { deckId, cardId } },
      create: { deckId, cardId, quantity: 1, selectedArtUrl },
      update: { quantity: { increment: 1 } },
    });
    const { updatedAt } = await tx.deck.update({
      where: { id: deckId },
      data: { updatedAt: new Date() },
      select: { updatedAt: true },
    });

    return {
      ok: true,
      change: {
        deckId,
        cardId,
        copies: row.quantity,
        selectedArtUrl: row.selectedArtUrl,
        totalCards: countCards(deck.cards) + 1,
        updatedAt,
      },
    };
  });
}

/** Removes one copy, and the card itself with its last copy. */
export async function removeCardCopy(
  userId: string,
  deckId: string,
  cardId: string
): Promise<DeckCardChangeResult> {
  return prisma.$transaction(async (tx) => {
    if (!(await lockOwnedDeck(tx, deckId, userId))) return DECK_NOT_FOUND;

    const deck = await tx.deck.findUniqueOrThrow({
      where: { id: deckId },
      select: DECK_ROWS_SELECT,
    });
    const row = deck.cards.find((deckCard) => deckCard.cardId === cardId);
    if (!row) {
      return { ok: false, status: 404, message: "Card is not in this deck" };
    }

    const copies = row.quantity - 1;
    const where = { deckId_cardId: { deckId, cardId } };
    if (copies > 0) {
      await tx.deckCard.update({ where, data: { quantity: copies } });
    } else {
      await tx.deckCard.delete({ where });
    }

    // A test order can't deal copies the deck no longer has.
    const breaksTestOrder = testOrderCopies(deck.testOrder, cardId) > copies;
    const { updatedAt } = await tx.deck.update({
      where: { id: deckId },
      data: {
        updatedAt: new Date(),
        ...(breaksTestOrder ? { testOrder: Prisma.JsonNull } : {}),
      },
      select: { updatedAt: true },
    });

    return {
      ok: true,
      change: {
        deckId,
        cardId,
        copies,
        selectedArtUrl: copies > 0 ? row.selectedArtUrl : null,
        totalCards: countCards(deck.cards) - 1,
        updatedAt,
      },
    };
  });
}

/**
 * The user's decks that can use a card, last edited first. One that is full or
 * at the copy limit is listed with `canAdd` false and `blockedMessage` saying
 * why (CARDS-AND-DECKS-SPEC §6.4). Returns null for an unknown card.
 */
export async function listDecksForCard(
  userId: string,
  cardId: string,
  rules: { allowBanned?: boolean } = {}
) {
  const [card, decks] = await Promise.all([
    prisma.card.findUnique({ where: { id: cardId }, select: CARD_SELECT }),
    prisma.deck.findMany({
      where: { userId },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 200,
      relationLoadStrategy: "join",
      select: {
        id: true,
        name: true,
        leaderArtUrl: true,
        updatedAt: true,
        leader: { select: CARD_SELECT },
        cards: {
          select: {
            cardId: true,
            quantity: true,
            card: { select: { name: true, color: true } },
          },
        },
      },
    }),
  ]);
  if (!card) return null;

  return decks.flatMap((deck) => {
    const copies =
      deck.cards.find((row) => row.cardId === cardId)?.quantity ?? 0;
    const check = checkCardAddition(
      toRuleLeader(deck.leader),
      deck.cards,
      toRuleCard(card),
      rules
    );
    if (!canDeckUseCard(check)) return [];

    return [
      {
        id: deck.id,
        name: deck.name,
        leader: {
          id: deck.leader.id,
          name: deck.leader.name,
          imageUrl: deck.leaderArtUrl ?? deck.leader.imageUrl,
        },
        colors: collectDeckColors(
          deck.leader.color,
          deck.cards.map((row) => row.card.color)
        ),
        totalCards: countCards(deck.cards),
        copies,
        maxCopies: maxCopiesInDeck(deck.cards, toRuleCard(card)),
        canAdd: check.allowed,
        blockedMessage: check.allowed ? null : check.message,
        updatedAt: deck.updatedAt,
      },
    ];
  });
}

/** For each listed card the user holds, the decks holding it, last edited first. */
export async function listDeckHoldings(
  userId: string,
  cardIds: readonly string[]
) {
  const rows = await prisma.deckCard.findMany({
    where: { cardId: { in: [...cardIds] }, deck: { userId } },
    select: {
      cardId: true,
      quantity: true,
      deck: { select: { id: true, name: true } },
    },
    orderBy: [{ deck: { updatedAt: "desc" } }, { deckId: "asc" }],
  });

  const byCard = new Map<string, typeof rows>();
  for (const row of rows) {
    const held = byCard.get(row.cardId);
    if (held) held.push(row);
    else byCard.set(row.cardId, [row]);
  }
  return cardIds.flatMap((cardId) => {
    const held = byCard.get(cardId);
    return held
      ? [
          {
            cardId,
            decks: held.map(({ deck, quantity }) => ({
              id: deck.id,
              name: deck.name,
              copies: quantity,
            })),
          },
        ]
      : [];
  });
}
