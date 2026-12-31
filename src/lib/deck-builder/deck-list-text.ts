import type { DeckCardEntry, DeckLeaderEntry } from "@/lib/deck-builder/state";

const TYPE_ORDER: Record<string, number> = { Character: 0, Event: 1, Stage: 2 };

export interface DeckListTextInput {
  name: string;
  leader: Pick<DeckLeaderEntry, "id" | "name"> | null;
  cards: readonly (Pick<DeckCardEntry, "cardId" | "quantity"> & {
    card: Pick<DeckCardEntry["card"], "type" | "cost">;
  })[];
}

/** A deck as plain text that the deck import can read back. */
export function deckListText({ name, leader, cards }: DeckListTextInput) {
  const typeOf = (type: string) => TYPE_ORDER[type] ?? 3;
  const sorted = [...cards].sort(
    (a, b) =>
      typeOf(a.card.type) - typeOf(b.card.type) ||
      (a.card.cost ?? 0) - (b.card.cost ?? 0)
  );

  return [
    `// Deck: ${name}`,
    ...(leader ? [`// Leader: ${leader.id} — ${leader.name}`] : []),
    "",
    ...(leader ? [`1x ${leader.id}`] : []),
    ...sorted.map((entry) => `${entry.quantity}x ${entry.cardId}`),
  ].join("\n");
}
