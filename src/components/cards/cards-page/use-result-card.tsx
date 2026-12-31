"use client";

import { useMemo, useState } from "react";
import { CardArtMenu } from "@/components/cards/card-art-menu";
import { pickArt, usePickedArt } from "@/lib/cards/picked-art";
import { toTooltipCard } from "@/lib/cards/tooltip-card";
import type { CardSearchResult } from "@/lib/validators/cards";

/** What a card shows in the results, as a tile or as a row. */
export function useResultCard(card: CardSearchResult) {
  const pickedArt = usePickedArt(card.id);
  const [artMenuOpen, setArtMenuOpen] = useState(false);
  const tooltip = useMemo(() => toTooltipCard(card), [card]);

  return {
    imageUrl: pickedArt ?? card.imageUrl,
    tooltip,
    menuOpen: artMenuOpen,
    artMenu: card.artVariants.length > 0 && (
      <CardArtMenu
        cardName={card.name}
        baseImageUrl={card.imageUrl}
        variants={card.artVariants}
        selectedUrl={pickedArt}
        onSelect={(imageUrl) => pickArt(card.id, imageUrl)}
        open={artMenuOpen}
        onOpenChange={setArtMenuOpen}
      />
    ),
  };
}
