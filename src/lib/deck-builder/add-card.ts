import { stripVariantSuffix } from "@shared/card-parsing";
import {
  MAIN_DECK_SIZE,
  getDeckCardCopyLimit,
  validateBannedPairs,
  validateDeck,
  type DeckCard,
  type DeckLeader,
} from "./validation";

export type CardAdditionRefusal =
  | "LEADER_CARD"
  | "COLOR"
  | "LEADER_RESTRICTION"
  | "BANNED"
  | "BANNED_PAIR"
  | "COPY_LIMIT"
  | "RESTRICTED"
  | "DECK_FULL";

/** Refusals that adding fewer copies or clearing space can't fix. */
const UNUSABLE_REASONS: ReadonlySet<CardAdditionRefusal> = new Set([
  "LEADER_CARD",
  "COLOR",
  "LEADER_RESTRICTION",
  "BANNED",
  "BANNED_PAIR",
]);

/** Whether the deck can use the card at all, even if there's no room now. */
export function canDeckUseCard(check: CardAdditionCheck): boolean {
  return check.allowed || !UNUSABLE_REASONS.has(check.reason);
}

export type CardAdditionCheck =
  | { allowed: true }
  | { allowed: false; reason: CardAdditionRefusal; message: string };

/** What the check needs to know about a card already in the deck. */
export interface DeckRow {
  cardId: string;
  quantity: number;
  card: { name: string };
}

/** Copies the rows already spend of `card`'s limit. Alternate-art rows share a
 *  card number, and the limit counts them all. */
function countCopies(rows: readonly DeckRow[], cardId: string): number {
  const number = stripVariantSuffix(cardId);
  return rows
    .filter((row) => stripVariantSuffix(row.cardId) === number)
    .reduce((sum, row) => sum + row.quantity, 0);
}

/** How many copies of `card` itself the deck may hold, space aside. */
export function maxCopiesInDeck(
  rows: readonly DeckRow[],
  card: DeckCard["card"]
): number {
  const limit =
    card.banStatus === "RESTRICTED" ? 1 : getDeckCardCopyLimit(card);
  const others = rows.filter((row) => row.cardId !== card.id);
  return Math.max(0, limit - countCopies(others, card.id));
}

/**
 * Whether one more copy of `card` fits the deck, and if not, why.
 *
 * Only the added card is judged: a deck that already breaks some other rule can
 * still take a legal card. The rules themselves come from `validateDeck`, so
 * this can't disagree with the legality shown on the deck.
 *
 * `allowBanned` is the "Show banned cards" setting: the deck may then become
 * illegal through a banned card or pair, but through nothing else.
 */
export function checkCardAddition(
  leader: DeckLeader,
  rows: readonly DeckRow[],
  card: DeckCard["card"],
  { allowBanned = false }: { allowBanned?: boolean } = {}
): CardAdditionCheck {
  const refuse = (
    reason: CardAdditionRefusal,
    message: string
  ): CardAdditionCheck => ({ allowed: false, reason, message });

  if (card.type === "Leader") {
    return refuse("LEADER_CARD", "Leader cards can't go in the main deck.");
  }

  const copies = countCopies(rows, card.id);
  const added: DeckCard = { cardId: card.id, quantity: copies + 1, card };

  const failed = new Set(
    validateDeck(leader, [added])
      .results.filter((result) => !result.passed)
      .map((result) => result.id)
  );

  if (failed.has("color-affinity")) {
    return refuse(
      "COLOR",
      `${card.name} doesn't share a color with ${leader.name}.`
    );
  }
  if (failed.has("leader-deck-restriction")) {
    return refuse(
      "LEADER_RESTRICTION",
      `${leader.name}'s deck rules don't allow ${card.name}.`
    );
  }
  // Not `ban-status`, which a banned Leader also fails.
  if (!allowBanned && card.banStatus === "BANNED") {
    return refuse("BANNED", `${card.name} is banned.`);
  }

  const pairs = validateBannedPairs(leader, [...rows, added]);
  if (!allowBanned && pairs.cardIds?.includes(card.id)) {
    return refuse(
      "BANNED_PAIR",
      `${card.name} is banned alongside a card already in this deck.`
    );
  }
  if (failed.has("restricted")) {
    return refuse("RESTRICTED", `${card.name} is limited to 1 copy.`);
  }
  if (failed.has("copy-limit")) {
    return refuse(
      "COPY_LIMIT",
      `This deck already has ${getDeckCardCopyLimit(card)} copies of ${card.name}.`
    );
  }

  const total = rows.reduce((sum, row) => sum + row.quantity, 0);
  if (total >= MAIN_DECK_SIZE) {
    return refuse("DECK_FULL", `This deck already has ${total} cards.`);
  }

  return { allowed: true };
}
