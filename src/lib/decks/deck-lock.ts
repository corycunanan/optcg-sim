import { Prisma } from "@prisma/client";

/**
 * Locks a deck the user owns for the rest of the transaction, so changes to its
 * card list run one after another. Returns false when the deck isn't theirs.
 */
export async function lockOwnedDeck(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
  deckId: string,
  userId: string
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT "id" FROM "decks" WHERE "id" = ${deckId} AND "userId" = ${userId} FOR UPDATE`
  );
  return rows.length > 0;
}
