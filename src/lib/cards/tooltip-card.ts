import type { CardData } from "@shared/game-types";
import { extractKeywords } from "@/lib/game/keywords";

/** The fields of a card row that the game's card tooltip reads. */
export interface TooltipCardRow {
  id: string;
  name: string;
  type: CardData["type"];
  color: string[];
  cost: number | null;
  power: number | null;
  counter: number | null;
  life: number | null;
  attribute: string[];
  traits: string[];
  effectText: string;
  triggerText: string | null;
  imageUrl: string;
}

/** A card row in the shape the game's card tooltip takes. */
export function toTooltipCard(row: TooltipCardRow): CardData {
  const { traits, ...card } = row;
  return {
    ...card,
    types: traits,
    keywords: extractKeywords(row.effectText, row.triggerText),
    effectSchema: null,
  };
}
