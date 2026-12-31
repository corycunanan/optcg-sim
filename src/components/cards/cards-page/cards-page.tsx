"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ListFilter } from "lucide-react";
import { CardFiltersDialog } from "@/components/cards/card-filters-dialog";
import { CardSearchBar } from "@/components/cards/card-search-bar";
import { NumberBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { CardFilterDraft } from "@/lib/cards/browser-params";
import type { CardsPageData } from "@/lib/cards/cards-page-data";
import {
  countFilters,
  effectiveSets,
  noPicks,
  toSections,
  toViewKey,
  type CardsDisplay,
  type CardTypeName,
} from "@/lib/cards/cards-query";
import { CardDialog } from "./card-dialog";
import { CardResultsRegion } from "./card-results";
import { FilterSidebar } from "./filter-sidebar";
import { QuickFilters } from "./quick-filters";
import { SortMenu } from "./sort-menu";
import { useCardFacets } from "./use-card-facets";
import { useCardResults } from "./use-card-results";
import { useCardsQuery } from "./use-cards-query";
import { useColumnCount } from "./use-column-count";
import { useDeckHoldings } from "./use-deck-holdings";
import { useResultsScroll } from "./use-results-scroll";

const CLEARED = { picks: noPicks(), linkOnly: {} };

const DISPLAY_OPTIONS: { value: CardsDisplay; label: string }[] = [
  { value: "type", label: "By type" },
  { value: "grid", label: "Grid" },
  { value: "list", label: "List" },
];

/** The Cards page (docs/design/CARDS-AND-DECKS-SPEC.md §5). */
export function CardsPage({ latestSet, sets, initial }: CardsPageData) {
  const pageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const openedHere = useRef(false);

  const { query, onPage, changeQuery, newViewRef } = useCardsQuery(latestSet);
  const facets = useCardFacets();
  const [folded, setFolded] = useState<ReadonlySet<CardTypeName>>(new Set());
  const sections = useMemo(
    () => toSections(query, latestSet),
    [query, latestSet]
  );
  const view = useCardResults(
    toViewKey(query, latestSet),
    sections,
    folded,
    initial
  );
  const columns = useColumnCount(pageRef);
  const rememberScroll = useResultsScroll(
    scrollRef,
    view.shown?.view,
    newViewRef
  );

  const pickedSets = effectiveSets(query, latestSet);
  const filterCount = countFilters(query);

  const foldSection = (type: CardTypeName) => {
    const next = new Set(folded);
    if (!next.delete(type)) next.add(type);
    setFolded(next);
  };

  const openCard = useCallback(
    (card: string) => {
      openedHere.current = true;
      changeQuery({ card });
    },
    [changeQuery]
  );
  const showCard = useCallback(
    (card: string) => changeQuery({ card }, { replace: true }),
    [changeQuery]
  );
  const closeCard = () => {
    // Opening a card added a step to the history; closing takes it back. A
    // card opened from a link has no such step.
    if (openedHere.current) window.history.back();
    else changeQuery({ card: null }, { replace: true });
    openedHere.current = false;
  };

  const { shown } = view;
  const cardsInOrder = useMemo(
    () =>
      (shown?.sections ?? []).flatMap(({ type, results }) =>
        type && folded.has(type) ? [] : results.cards
      ),
    [shown, folded]
  );
  useDeckHoldings(cardsInOrder, onPage);

  const sidebar = (
    <FilterSidebar
      picks={query.picks}
      filterCount={filterCount}
      facets={facets}
      onChange={(filter, selected) =>
        changeQuery({ picks: { [filter]: selected } })
      }
      onClearAll={() => changeQuery(CLEARED)}
    />
  );

  return (
    <TooltipProvider>
      <div ref={pageRef} className="@container/cards flex min-h-0 flex-1">
        <aside className="border-border hidden w-74 shrink-0 flex-col border-r @min-[1200px]/cards:flex">
          {sidebar}
        </aside>
        <div
          ref={scrollRef}
          onScroll={rememberScroll}
          className="min-w-0 flex-1 overflow-y-auto"
        >
          <header className="border-border bg-background z-10 flex flex-col gap-4 border-b p-4 @min-[640px]/cards:p-8 @min-[1024px]/cards:sticky @min-[1024px]/cards:top-0">
            <div className="flex items-center justify-between gap-4">
              <h1 className="font-display text-3xl">Cards</h1>
              <OldFilters
                sets={sets}
                pickedSets={pickedSets}
                query={query}
                onChange={changeQuery}
              />
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <CardSearchBar
                  className="min-w-64 flex-1"
                  value={query.q}
                  onSearch={(q) =>
                    // Refining a search is one step back, not one per pause.
                    changeQuery({ q }, { replace: Boolean(q && query.q) })
                  }
                  sets={{
                    options: sets,
                    selected: pickedSets,
                    onChange: (picked) =>
                      changeQuery({
                        sets: picked.length === sets.length ? [] : picked,
                      }),
                  }}
                />
                <Sheet>
                  <SheetTrigger asChild>
                    <Button
                      type="button"
                      size="md"
                      elevation="flat"
                      className="@min-[1200px]/cards:hidden"
                    >
                      <ListFilter aria-hidden />
                      Filters
                      <NumberBadge value={filterCount} label="on" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    side="left"
                    aria-describedby={undefined}
                    className="gap-0 data-[side=left]:w-74"
                    showCloseButton={false}
                  >
                    <SheetTitle className="sr-only">Filters</SheetTitle>
                    {sidebar}
                  </SheetContent>
                </Sheet>
                <SortMenu
                  rules={query.sort}
                  onChange={(sort) => changeQuery({ sort })}
                />
                <span
                  aria-hidden
                  className="bg-border hidden h-6 w-px @min-[1024px]/cards:block"
                />
                <SegmentedControl
                  aria-label="Display"
                  value={query.display}
                  onValueChange={(display) => changeQuery({ display })}
                  options={DISPLAY_OPTIONS}
                />
              </div>
              <QuickFilters
                picks={query.picks}
                onChange={(filter, selected) =>
                  changeQuery({ picks: { [filter]: selected } })
                }
                className="flex gap-3 overflow-x-auto @min-[1024px]/cards:overflow-visible"
              />
            </div>
          </header>
          {/* Tabbing to a card must not leave it under the pinned header. The
              header's own controls need no such margin, so it isn't padding on
              the scroll area. */}
          <div className="p-4 @min-[640px]/cards:p-8 @min-[1024px]/cards:[&_[data-tile-art]]:scroll-mt-56">
            <CardResultsRegion
              view={view}
              query={query}
              hasSets={pickedSets.length > 0}
              columns={columns}
              folded={folded}
              onFold={foldSection}
              onOpen={openCard}
              onClearSearch={() => changeQuery({ q: "" })}
              onClearFilters={() => changeQuery(CLEARED)}
              onAllSets={() => changeQuery({ sets: [] })}
            />
          </div>
        </div>
      </div>
      {query.card && (
        <CardDialog
          cardId={query.card}
          cards={cardsInOrder}
          hasMore={view.next !== null}
          onLoadMore={view.loadMore}
          onNavigate={showCard}
          onFindEffect={(effect) => {
            openedHere.current = false;
            changeQuery({
              ...CLEARED,
              picks: { ...noPicks(), effects: [effect] },
              q: "",
              sets: [],
              card: null,
            });
          }}
          onClose={closeCard}
        />
      )}
    </TooltipProvider>
  );
}

/**
 * The dialog from the old page. Its block and printing filters have no control
 * on this page, so it stays reachable until OPT-1162 removes it.
 */
function OldFilters({
  sets,
  pickedSets,
  query,
  onChange,
}: {
  sets: CardsPageData["sets"];
  pickedSets: string[];
  query: ReturnType<typeof useCardsQuery>["query"];
  onChange: ReturnType<typeof useCardsQuery>["changeQuery"];
}) {
  const [open, setOpen] = useState(false);
  const apply = (draft: CardFilterDraft) => {
    setOpen(false);
    onChange(({ linkOnly }) => {
      const kept = { ...linkOnly };
      delete kept.block;
      delete kept.originOnly;
      return {
        sets: draft.sets,
        picks: { color: draft.colors, type: draft.types },
        linkOnly: {
          ...kept,
          ...(draft.blocks.length > 0 && { block: draft.blocks.join(",") }),
          ...(draft.originOnly && { originOnly: "true" }),
        },
      };
    });
  };

  return (
    <>
      <Button
        type="button"
        size="md"
        elevation="flat"
        onClick={() => setOpen(true)}
      >
        More filters
      </Button>
      <CardFiltersDialog
        open={open}
        onOpenChange={setOpen}
        sets={sets}
        filters={{
          q: query.q,
          color: query.picks.color.join(","),
          type: query.picks.type.join(","),
          set: pickedSets.join(","),
          block: query.linkOnly.block ?? "",
          originOnly: query.linkOnly.originOnly ?? "",
        }}
        onApply={apply}
      />
    </>
  );
}
