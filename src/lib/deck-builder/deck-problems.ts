import { stripVariantSuffix } from "@shared/card-parsing";
import { BANNED_PAIRS } from "./banned-pairs";
import {
  DEFAULT_COPY_LIMIT,
  MAIN_DECK_SIZE,
  type DeckValidation,
  type ValidationResult,
} from "./validation";

/** A run of text. With a `cardId` it names that card and can link to it. */
export interface DeckProblemPart {
  text: string;
  cardId?: string;
}

/** One broken rule in plain words. Plain data, so an API can return it. */
export interface DeckProblem {
  id: string;
  parts: DeckProblemPart[];
}

/** What the wording needs to know about the deck. */
export interface DeckProblemInput {
  leader: { id: string; name: string } | null;
  cards: readonly {
    cardId: string;
    quantity: number;
    card: { name: string };
  }[];
}

interface NamedCard {
  cardId: string;
  number: string;
  name: string;
  copies: number;
}

const MAX_NAMES = 5;
const MAX_PAIRS = 2;

const BAN_PROBLEMS: ReadonlySet<string> = new Set([
  "ban-status",
  "banned-pair",
]);

/** Whether the ban list forbids the deck, however complete it is. */
export function breaksBanList(problems: readonly DeckProblem[]): boolean {
  return problems.some(({ id }) => BAN_PROBLEMS.has(id));
}

export function deckProblemText(problem: DeckProblem): string {
  return problem.parts.map((part) => part.text).join("");
}

/**
 * Words every broken rule for the deck status badge
 * (docs/design/CARDS-AND-DECKS-SPEC.md §4.3). `validateDeck` decides the rules
 * and their order; this only words them.
 */
export function describeDeckProblems(
  validation: Pick<DeckValidation, "results" | "stats">,
  deck: DeckProblemInput
): DeckProblem[] {
  return validation.results
    .filter((result) => !result.passed && result.severity === "error")
    .map((result) => ({
      id: result.id,
      parts: wordProblem(result, validation.stats.totalCards, deck),
    }));
}

function wordProblem(
  result: ValidationResult,
  totalCards: number,
  deck: DeckProblemInput
): DeckProblemPart[] {
  const cards = namedCards(result.cardIds ?? [], deck);

  switch (result.id) {
    case "leader":
      return [{ text: "Pick a Leader." }];
    case "deck-size":
      return [{ text: wordDeckSize(totalCards) }];
    case "copy-limit":
      return listCards(
        `Too many copies (limit ${DEFAULT_COPY_LIMIT}): `,
        cards,
        true
      );
    case "color-affinity":
      return listCards("Doesn't match your Leader's color: ", cards);
    case "leader-deck-restriction":
      return listCards(
        `${deck.leader?.name ?? "Your Leader"} can't use: `,
        cards
      );
    case "ban-status":
      return listCards("Banned: ", cards);
    case "banned-pair":
      return listPairs(cards);
    case "restricted":
      return listCards("Restricted to 1 copy: ", cards, true);
    case "no-leaders-in-deck":
      return listCards("Leaders can't be in the main deck: ", cards);
    default:
      return [{ text: result.message }];
  }
}

function wordDeckSize(totalCards: number): string {
  const missing = MAIN_DECK_SIZE - totalCards;
  if (missing > 0) return `Add ${missing} more ${plural(missing)}.`;
  return `Remove ${-missing} ${plural(-missing)}.`;
}

function plural(count: number): string {
  return count === 1 ? "card" : "cards";
}

/**
 * The cards at fault, one per card number: alternate arts are the same card.
 * Cards that share a name also show their number, or the list would repeat
 * itself without saying which is which.
 */
function namedCards(
  cardIds: readonly string[],
  { leader, cards }: DeckProblemInput
): NamedCard[] {
  const byNumber = new Map<string, NamedCard>();
  const inDeck = new Map(cards.map((row) => [row.cardId, row.card.name]));
  for (const cardId of cardIds) {
    const number = stripVariantSuffix(cardId);
    const name =
      inDeck.get(cardId) ?? (leader?.id === cardId ? leader.name : undefined);
    if (name === undefined || byNumber.has(number)) continue;
    const copies = cards
      .filter((row) => stripVariantSuffix(row.cardId) === number)
      .reduce((sum, row) => sum + row.quantity, 0);
    byNumber.set(number, { cardId, number, name, copies });
  }

  const named = [...byNumber.values()];
  return named.map((card) => ({
    ...card,
    name: named.some((o) => o !== card && o.name === card.name)
      ? `${card.name} ${card.number}`
      : card.name,
  }));
}

function listCards(
  lead: string,
  cards: readonly NamedCard[],
  withCopies = false
): DeckProblemPart[] {
  const shown = cards.slice(0, MAX_NAMES);
  const hidden = cards.length - shown.length;
  return [
    { text: lead },
    ...shown.flatMap((card, index) => [
      ...(index > 0 ? [{ text: ", " }] : []),
      { text: card.name, cardId: card.cardId },
      ...(withCopies ? [{ text: ` (${card.copies})` }] : []),
    ]),
    { text: hidden > 0 ? ` and ${hidden} more.` : "." },
  ];
}

function listPairs(cards: readonly NamedCard[]): DeckProblemPart[] {
  const byNumber = new Map(cards.map((card) => [card.number, card]));
  const pairs = BANNED_PAIRS.flatMap(({ cardIds: [first, second] }) => {
    const a = byNumber.get(first);
    const b = byNumber.get(second);
    return a && b ? [[a, b] as const] : [];
  });
  const shown = pairs.slice(0, MAX_PAIRS);
  const hidden = pairs.length - shown.length;
  return [
    { text: "Can't be in the same deck: " },
    ...shown.flatMap(([a, b], index) => [
      ...(index > 0 ? [{ text: "; " }] : []),
      { text: a.name, cardId: a.cardId },
      { text: " and " },
      { text: b.name, cardId: b.cardId },
    ]),
    {
      text:
        hidden > 0
          ? `; and ${hidden} more ${hidden === 1 ? "pair" : "pairs"}.`
          : ".",
    },
  ];
}
