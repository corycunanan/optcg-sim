import { toTooltipCard, type TooltipCardRow } from "@/lib/cards/tooltip-card";

/** The game tooltip for a card row from the API, which types `type` as text. */
export function poolTooltip(
  card: Omit<TooltipCardRow, "type"> & { type: string }
) {
  return toTooltipCard({ ...card, type: card.type as TooltipCardRow["type"] });
}
