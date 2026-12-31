"use client";

import { useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CardDetailModal } from "@/components/cards/card-detail-modal";
import { Button } from "@/components/ui/button";
import type { CardSearchResult } from "@/lib/validators/cards";

/** Load the next cards while this many are still ahead. */
const LOAD_AHEAD = 5;

/** The dialog of the open card, with arrows through the results. */
export function OpenCard({
  cardId,
  cards,
  hasMore,
  onLoadMore,
  onNavigate,
  onClose,
}: {
  cardId: string;
  /** The results loaded so far, in order. */
  cards: readonly CardSearchResult[];
  hasMore: boolean;
  onLoadMore: () => void;
  onNavigate: (cardId: string) => void;
  onClose: () => void;
}) {
  const index = cards.findIndex((card) => card.id === cardId);
  const previous = index > 0 ? cards[index - 1].id : undefined;
  const next = index >= 0 ? cards[index + 1]?.id : undefined;

  const nearEnd = hasMore && index >= 0 && index >= cards.length - LOAD_AHEAD;
  useEffect(() => {
    if (nearEnd) onLoadMore();
  }, [nearEnd, onLoadMore]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && previous) onNavigate(previous);
      if (event.key === "ArrowRight" && next) onNavigate(next);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [previous, next, onNavigate]);

  return (
    <CardDetailModal
      cardId={cardId}
      onClose={onClose}
      footer={() => (
        <div className="flex gap-2">
          <Button
            size="sm"
            elevation="flat"
            onClick={() => previous && onNavigate(previous)}
            disabled={!previous}
          >
            <ChevronLeft data-icon="inline-start" />
            Previous
          </Button>
          <Button
            size="sm"
            elevation="flat"
            onClick={() => next && onNavigate(next)}
            disabled={!next}
          >
            Next
            <ChevronRight data-icon="inline-end" />
          </Button>
        </div>
      )}
    />
  );
}
