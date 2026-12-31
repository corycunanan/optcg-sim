"use client";

import { memo, useMemo } from "react";
import { CardTile } from "@/components/cards/card-tile";
import { toTooltipCard } from "@/lib/cards/tooltip-card";
import type { CardSearchResult } from "@/lib/validators/cards";

/** One card in the results grid. */
export const ResultTile = memo(function ResultTile({
  card,
  tooltipSide,
  onOpen,
}: {
  card: CardSearchResult;
  tooltipSide: "left" | "right";
  onOpen: (cardId: string) => void;
}) {
  const tooltip = useMemo(() => toTooltipCard(card), [card]);

  return (
    <CardTile
      name={card.name}
      cardId={card.id}
      imageUrl={card.imageUrl}
      tooltip={tooltip}
      tooltipSide={tooltipSide}
      onActivate={() => onOpen(card.id)}
    />
  );
});
