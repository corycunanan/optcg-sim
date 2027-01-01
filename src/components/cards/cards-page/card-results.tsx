"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { CardTileSkeleton } from "@/components/cards/card-tile-skeleton";
import { useLoadMore } from "@/hooks/use-load-more";
import type { CardsQuery, CardTypeName } from "@/lib/cards/cards-query";
import { cn } from "@/lib/utils";
import { CARD_GRID_CLASS } from "./card-grid-class";
import { BlankRow, CARD_LIST_CLASS, ResultRow } from "./result-row";
import { ResultTile } from "./result-tile";
import { LoadFailed, LoadMoreFailed, NoMatch } from "./results-messages";
import type { CardResultsView, ShownSection } from "./use-card-results";

/** The cards, and everything that can be said in their place
 *  (docs/design/CARDS-AND-DECKS-SPEC.md §5.5 to §5.8). */
export function CardResultsRegion({
  view,
  query,
  hasSets,
  columns,
  folded,
  onFold,
  onOpen,
  onClearSearch,
  onClearFilters,
  onAllSets,
}: {
  view: CardResultsView;
  query: CardsQuery;
  hasSets: boolean;
  columns: number;
  folded: ReadonlySet<CardTypeName>;
  onFold: (type: CardTypeName) => void;
  onOpen: (cardId: string) => void;
  onClearSearch: () => void;
  onClearFilters: () => void;
  onAllSets: () => void;
}) {
  const { shown, pending, failure, moreFailure, next, loadMore } = view;
  const markerRef = useLoadMore({
    onLoadMore: loadMore,
    loaded: (shown?.sections ?? []).reduce(
      (sum, { results }) => sum + results.cards.length,
      0
    ),
  });
  const list = query.display === "list";

  if (failure) return <LoadFailed failure={failure} onRetry={loadMore} />;
  if (!shown) {
    return (
      <div
        role="status"
        aria-busy
        aria-label="Loading cards"
        className={list ? CARD_LIST_CLASS : CARD_GRID_CLASS}
      >
        <Blanks count={list ? 6 : 10} list={list} />
      </div>
    );
  }

  const { sections } = shown;
  const waiting = next !== null && !moreFailure;
  // A section without cards adds nothing to look past, so the search after it
  // gets a marker of its own.
  const marker = waiting && !pending && (
    <div key={next.search} ref={markerRef} />
  );
  const nextIsShown = sections.some(({ type }) => type === next?.type);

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
        {!pending && describeTotals(sections)}
      </p>
      {sections.length === 0 && !pending && (
        <NoMatch
          query={query}
          hasSets={hasSets}
          onClearSearch={onClearSearch}
          onClearFilters={onClearFilters}
          onAllSets={onAllSets}
        />
      )}
      <div className="flex flex-col gap-6">
        {sections.map(({ type, results: { cards, total } }) => {
          const isNext = next?.type === type;
          const blanks = !waiting || !isNext ? 0 : list ? 1 : columns;
          const content = (
            <>
              <div className={list ? CARD_LIST_CLASS : CARD_GRID_CLASS}>
                {cards.map((card, index) =>
                  list ? (
                    <ResultRow key={card.id} card={card} onOpen={onOpen} />
                  ) : (
                    <ResultTile
                      key={card.id}
                      card={card}
                      tooltipSide={tooltipSideOf(index % columns, columns)}
                      onOpen={onOpen}
                    />
                  )
                )}
                <Blanks
                  count={blanks && blanks - (cards.length % blanks)}
                  list={list}
                />
              </div>
              {isNext && marker}
            </>
          );
          return type ? (
            <TypeSection
              key={type}
              type={type}
              total={total}
              folded={folded.has(type)}
              onFold={onFold}
            >
              {content}
            </TypeSection>
          ) : (
            <div key="all">{content}</div>
          );
        })}
      </div>
      {!nextIsShown && marker}
      {moreFailure && (
        <LoadMoreFailed failure={moreFailure} onRetry={loadMore} />
      )}
      {!next && sections.length > 0 && (
        <p className="text-content-tertiary pt-8 text-center text-sm">
          That&apos;s every card that matches.
        </p>
      )}
    </div>
  );
}

function describeTotals(sections: readonly ShownSection[]) {
  return sections
    .map(({ type, results: { total } }) =>
      type ? `${type}s: ${total}` : `${total} ${total === 1 ? "card" : "cards"}`
    )
    .join(", ");
}

function Blanks({ count, list }: { count: number; list: boolean }) {
  return Array.from({ length: count }, (_, i) =>
    list ? <BlankRow key={i} /> : <CardTileSkeleton key={i} />
  );
}

/** One card type under a heading that folds it away. */
function TypeSection({
  type,
  total,
  folded,
  onFold,
  children,
}: {
  type: CardTypeName;
  total: number;
  folded: boolean;
  onFold: (type: CardTypeName) => void;
  children: ReactNode;
}) {
  return (
    <section aria-label={`${type}s`}>
      <h2>
        <button
          type="button"
          aria-expanded={!folded}
          onClick={() => onFold(type)}
          className="focus-visible:outline-border-focus flex h-8 cursor-pointer items-center gap-2 rounded-md pr-2 focus-visible:outline-2 @min-[1024px]/cards:scroll-mt-56"
        >
          <ChevronRight
            aria-hidden
            className={cn(
              "text-content-secondary size-4 transition-transform",
              !folded && "rotate-90"
            )}
          />
          <span className="font-display text-xl">{type}s</span>
          <span className="text-content-secondary text-sm tabular-nums">
            {total.toLocaleString("en-US")}
          </span>
        </button>
      </h2>
      {!folded && <div className="pt-4">{children}</div>}
    </section>
  );
}

/** Where a tile's tooltip has room: beside it, or above when the window is too
 *  narrow for that. */
function tooltipSideOf(column: number, columns: number) {
  if (columns === 2 || (columns === 3 && column === 1)) return "top";
  return column >= columns - 2 ? "left" : "right";
}
