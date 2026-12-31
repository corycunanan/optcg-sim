"use client";

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { CardArtMenu } from "@/components/cards/card-art-menu";
import { CardTileControl } from "@/components/cards/card-tile";
import { pickArt, usePickedArt } from "@/lib/cards/picked-art";
import { toTooltipCard } from "@/lib/cards/tooltip-card";
import type { CardSearchResult } from "@/lib/validators/cards";
import { DeckMenu, useDeckLabel } from "./deck-menu";

/** What a card shows in the results, as a tile or as a row. */
export function useResultCard(card: CardSearchResult) {
  const pickedArt = usePickedArt(card.id);
  const [artMenuOpen, setArtMenuOpen] = useState(false);
  const [deckMenuOpen, setDeckMenuOpen] = useState(false);
  const deckLabel = useDeckLabel(card.id);
  const tooltip = useMemo(() => toTooltipCard(card), [card]);

  return {
    imageUrl: pickedArt ?? card.imageUrl,
    tooltip,
    menuOpen: artMenuOpen || deckMenuOpen,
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
    deckMenu: (
      <DeckMenu card={card} open={deckMenuOpen} onOpenChange={setDeckMenuOpen}>
        <CardTileControl
          aria-label={
            deckLabel === "Add to deck"
              ? `Add ${card.name} to a deck`
              : `${deckLabel}. Change decks for ${card.name}`
          }
          className="w-full justify-between"
        >
          <span className="truncate">{deckLabel}</span>
          <ChevronRight aria-hidden />
        </CardTileControl>
      </DeckMenu>
    ),
  };
}
