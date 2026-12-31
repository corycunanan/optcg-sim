"use client";

import { useState } from "react";
import type { DeckPageData } from "@/lib/decks/deck-page";
import { DeckPageCards } from "./deck-page-cards";
import { DeckPageHeader, type CardSide } from "./deck-page-header";
import { DeckSettingsMenu } from "./deck-settings-menu";
import { useDeckPreview } from "./use-deck-preview";

/** The read-only deck page (docs/design/CARDS-AND-DECKS-SPEC.md §9). */
export function DeckPageView({
  deck,
  initialPreview,
}: {
  deck: DeckPageData;
  /** The raw preview cookie, so the first paint has the right layout. */
  initialPreview: string | undefined;
}) {
  const [side, setSide] = useState<CardSide>("front");
  const [preview, setPreview] = useDeckPreview(initialPreview);

  return (
    <>
      <DeckPageHeader
        deck={deck}
        side={side}
        onSideChange={setSide}
        preview={preview}
        onPreviewChange={setPreview}
        settings={<DeckSettingsMenu deck={deck} />}
      />
      <div className="px-4 py-8 @min-[40rem]/page:px-8">
        <DeckPageCards
          deck={deck}
          preview={preview}
          faceDown={side === "back"}
        />
      </div>
    </>
  );
}
