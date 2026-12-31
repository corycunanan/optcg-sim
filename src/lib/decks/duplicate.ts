import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

/** "Name (copy)", then "Name (copy 2)" and up, skipping names already taken. */
export function nextCopyName(name: string, taken: ReadonlySet<string>): string {
  const base = name.replace(/ \(copy(?: \d+)?\)$/, "");
  let candidate = `${base} (copy)`;
  for (let n = 2; taken.has(candidate); n += 1) {
    candidate = `${base} (copy ${n})`;
  }
  return candidate;
}

/**
 * Copies a deck the user owns, with every card, art, back and test order.
 * Returns null when the deck isn't theirs.
 */
export async function duplicateDeck(userId: string, deckId: string) {
  return prisma.$transaction(async (tx) => {
    const source = await tx.deck.findFirst({
      where: { id: deckId, userId },
      include: { cards: true },
    });
    if (!source) return null;

    const decks = await tx.deck.findMany({
      where: { userId },
      select: { name: true },
    });

    return tx.deck.create({
      data: {
        userId,
        name: nextCopyName(source.name, new Set(decks.map(({ name }) => name))),
        leaderId: source.leaderId,
        leaderArtUrl: source.leaderArtUrl,
        sleeveUrl: source.sleeveUrl,
        donArtUrl: source.donArtUrl,
        donBackUrl: source.donBackUrl,
        testOrder: source.testOrder ?? Prisma.JsonNull,
        format: source.format,
        cards: {
          createMany: {
            data: source.cards.map(({ cardId, quantity, selectedArtUrl }) => ({
              cardId,
              quantity,
              selectedArtUrl,
            })),
          },
        },
      },
      select: { id: true, name: true },
    });
  });
}
