"use client";

import { memo } from "react";
import { CardTile } from "@/components/cards/card-tile";
import type { CardSearchResult } from "@/lib/validators/cards";
import { useResultCard } from "./use-result-card";

/** One card in the results grid. */
export const ResultTile = memo(function ResultTile({
  card,
  tooltipSide,
  onOpen,
}: {
  card: CardSearchResult;
  tooltipSide: "left" | "right" | "top";
  onOpen: (cardId: string) => void;
}) {
  const { imageUrl, tooltip, menuOpen, artMenu, deckMenu } =
    useResultCard(card);

  return (
    <CardTile
      name={card.name}
      cardId={card.id}
      imageUrl={imageUrl}
      tooltip={tooltip}
      tooltipSide={tooltipSide}
      topControl={artMenu}
      bottomControl={deckMenu}
      menuOpen={menuOpen}
      onActivate={() => onOpen(card.id)}
    />
  );
});
