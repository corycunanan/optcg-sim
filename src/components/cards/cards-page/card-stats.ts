import type { CardSearchResult } from "@/lib/validators/cards";

/** The stats a card prints. A Leader has Life in place of a cost. */
export function statsOf(card: CardSearchResult) {
  return [
    { label: "Life", value: card.type === "Leader" ? card.life : null },
    { label: "Cost", value: card.type === "Leader" ? null : card.cost },
    { label: "Power", value: card.power },
    { label: "Counter", value: card.counter },
  ].filter(({ value }) => value !== null);
}
