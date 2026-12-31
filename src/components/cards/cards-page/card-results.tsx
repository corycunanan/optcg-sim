"use client";

import type { RefObject } from "react";
import { CardTileSkeleton } from "@/components/cards/card-tile-skeleton";
import { hasMoreCards } from "@/lib/cards/card-results";
import type { CardsQuery } from "@/lib/cards/cards-query";
import { cn } from "@/lib/utils";
import { CARD_GRID_CLASS } from "./card-grid-class";
import { ResultTile } from "./result-tile";
import { LoadFailed, LoadMoreFailed, NoMatch } from "./results-messages";
import type { CardResultsView } from "./use-card-results";
import { useLoadMore } from "./use-load-more";

function BlankCards({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => <CardTileSkeleton key={i} />);
}

/** The cards, and everything that can be said in their place
 *  (docs/design/CARDS-AND-DECKS-SPEC.md §5.5 and §5.8). */
export function CardResultsRegion({
  view,
  query,
  hasSets,
  columns,
  scrollRef,
  onOpen,
  onClearSearch,
  onClearFilters,
  onAllSets,
}: {
  view: CardResultsView;
  query: CardsQuery;
  hasSets: boolean;
  columns: number;
  scrollRef: RefObject<HTMLElement | null>;
  onOpen: (cardId: string) => void;
  onClearSearch: () => void;
  onClearFilters: () => void;
  onAllSets: () => void;
}) {
  const { shown, pending, failure, moreFailure, loadMore } = view;
  const markerRef = useLoadMore(scrollRef, shown?.results, loadMore);

  if (failure) return <LoadFailed failure={failure} onRetry={loadMore} />;
  if (!shown) {
    return (
      <div
        role="status"
        aria-busy
        aria-label="Loading cards"
        className={CARD_GRID_CLASS}
      >
        <BlankCards count={10} />
      </div>
    );
  }

  const { cards, total } = shown.results;
  const more = hasMoreCards(shown.results);

  return (
    <div
      aria-busy={pending}
      className={cn(
        "transition-opacity",
        // A quick answer never dims the cards it replaces.
        pending && "opacity-60 delay-300"
      )}
    >
      <p role="status" className="sr-only">
        {!pending && `${total} ${total === 1 ? "card" : "cards"}`}
      </p>
      {cards.length === 0 && !pending && (
        <NoMatch
          query={query}
          hasSets={hasSets}
          onClearSearch={onClearSearch}
          onClearFilters={onClearFilters}
          onAllSets={onAllSets}
        />
      )}
      <div className={CARD_GRID_CLASS}>
        {cards.map((card, index) => (
          <ResultTile
            key={card.id}
            card={card}
            tooltipSide={index % columns >= columns - 2 ? "left" : "right"}
            onOpen={onOpen}
          />
        ))}
        {more && !moreFailure && (
          <BlankCards count={columns - (cards.length % columns)} />
        )}
      </div>
      {more && !moreFailure && !pending && <div ref={markerRef} />}
      {moreFailure && (
        <LoadMoreFailed failure={moreFailure} onRetry={loadMore} />
      )}
      {!more && cards.length > 0 && (
        <p className="text-content-tertiary pt-8 text-center text-sm">
          That&apos;s every card that matches.
        </p>
      )}
    </div>
  );
}
