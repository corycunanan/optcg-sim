import {
  collectDeckRestrictionRules,
  collectRuleModifications,
  getDeckCardCopyLimit,
  isCardAllowedByDeckRestrictionRules,
  type DeckCard,
} from "./validation";

type FitCard = Pick<DeckCard["card"], "name" | "color" | "type" | "cost"> &
  Parameters<typeof isCardAllowedByDeckRestrictionRules>[1];

interface FitLeader {
  color: string[];
  effectSchema?: unknown | null;
}

/**
 * Whether a Leader can use a card, by color and by the Leader's own deck
 * rules. Reads the Leader once, so the test is cheap to run on many cards.
 * Bans are not judged here: they don't depend on the Leader.
 */
export function createLeaderFit(leader: FitLeader): (card: FitCard) => boolean {
  const rules = collectDeckRestrictionRules(leader);
  return (card) =>
    card.color.some((color) => leader.color.includes(color)) &&
    isCardAllowedByDeckRestrictionRules(rules, card);
}

/** Copies in the deck that the Leader can't use. */
export function countUnusableCopies(
  leader: FitLeader,
  rows: Iterable<{ quantity: number; card: FitCard }>
): number {
  const fits = createLeaderFit(leader);
  let copies = 0;
  for (const row of rows) if (!fits(row.card)) copies += row.quantity;
  return copies;
}

/** How many copies of one card number a deck may hold. */
export function getAllowedCopies(card: {
  banStatus: string;
  effectSchema?: unknown | null;
}): number {
  return card.banStatus === "RESTRICTED" ? 1 : getDeckCardCopyLimit(card);
}

/**
 * An effect schema cut down to the parts that decide how a deck is built. A
 * long list of cards then travels without its game effects.
 */
export function keepDeckRules(effectSchema: unknown) {
  const rules = collectRuleModifications(effectSchema);
  return rules.length > 0 ? { rule_modifications: rules } : null;
}
