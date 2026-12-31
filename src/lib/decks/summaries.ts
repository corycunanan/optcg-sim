import { prisma } from "@/lib/db";
import { CARD_SELECT } from "@/lib/decks/card-select";
import { collectDeckColors } from "@/lib/decks/colors";
import { validateStoredDeck, type DeckRuleCard } from "@/lib/decks/playable";

const PREVIEW_CARD_COUNT = 4;

/** Most copies first, ties to the higher cost, then card ID so it's stable. */
function pickPreviewCards<
  T extends { cardId: string; quantity: number; card: DeckRuleCard },
>(rows: readonly T[]): T[] {
  return [...rows]
    .sort(
      (a, b) =>
        b.quantity - a.quantity ||
        (b.card.cost ?? -1) - (a.card.cost ?? -1) ||
        (a.cardId < b.cardId ? -1 : 1)
    )
    .slice(0, PREVIEW_CARD_COUNT);
}

/**
 * Everything a deck tile shows, for all of a user's decks, last edited first.
 *
 * Two queries however many decks there are: legality needs each card's rules
 * text and effect schema, so distinct cards load once instead of once per deck,
 * and none of that text is returned.
 */
export async function listDeckSummaries(userId: string) {
  // OPT-199 — cap defensive read size. A user has no UI path to >200 decks
  // today; if that ever changes, switch to cursor pagination rather than
  // raise this number.
  const decks = await prisma.deck.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 200,
    // OPT-362 — one round trip via LATERAL JOIN instead of one per relation.
    relationLoadStrategy: "join",
    select: {
      id: true,
      name: true,
      leaderId: true,
      leaderArtUrl: true,
      format: true,
      createdAt: true,
      updatedAt: true,
      cards: {
        select: { cardId: true, quantity: true, selectedArtUrl: true },
      },
    },
  });
  if (decks.length === 0) return [];

  const cardIds = new Set(
    decks.flatMap((deck) => [
      deck.leaderId,
      ...deck.cards.map(({ cardId }) => cardId),
    ])
  );
  const cards = await prisma.card.findMany({
    where: { id: { in: [...cardIds] } },
    select: CARD_SELECT,
  });
  const cardById = new Map<string, DeckRuleCard>(
    cards.map((card) => [card.id, card])
  );

  return decks.map((deck) => {
    const leader = cardById.get(deck.leaderId);
    const rows = deck.cards.flatMap((row) => {
      const card = cardById.get(row.cardId);
      return card ? [{ ...row, card }] : [];
    });
    const validation = validateStoredDeck(deck, cardById);
    const quantityById = new Map(
      deck.cards.map((row) => [row.cardId, row.quantity])
    );

    return {
      id: deck.id,
      name: deck.name,
      leaderId: deck.leaderId,
      leaderName: leader?.name ?? null,
      leaderImageUrl: deck.leaderArtUrl ?? leader?.imageUrl ?? null,
      format: deck.format,
      totalCards: validation.stats.totalCards,
      // OPT-617 — leader-inclusive, shared with the /decks page so the dots
      // there and the colours here can never disagree.
      colors: collectDeckColors(
        leader?.color ?? [],
        rows.map(({ card }) => card.color)
      ),
      coverImage: rows[0]?.card.imageUrl ?? null,
      previewCards: pickPreviewCards(rows).map((row) => ({
        cardId: row.cardId,
        name: row.card.name,
        imageUrl: row.selectedArtUrl ?? row.card.imageUrl,
        quantity: row.quantity,
      })),
      isLegal: validation.isValid,
      problems: validation.results
        .filter((result) => !result.passed && result.severity === "error")
        .map(({ id, rule, message, cardIds = [] }) => ({
          id,
          rule,
          message,
          // Names and copies, so the problem list can word each rule itself.
          cards: cardIds.map((cardId) => ({
            cardId,
            name: cardById.get(cardId)?.name ?? cardId,
            quantity: quantityById.get(cardId) ?? 0,
          })),
        })),
      createdAt: deck.createdAt,
      updatedAt: deck.updatedAt,
    };
  });
}
