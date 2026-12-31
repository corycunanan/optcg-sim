"use client";

import { useCallback, useRef, useState } from "react";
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
import type { CardFilterDraft } from "@/lib/cards/browser-params";
import type { CardsPageData } from "@/lib/cards/cards-page-data";
import {
  countFilters,
  effectiveSets,
  noPicks,
  toSearchParams,
} from "@/lib/cards/cards-query";
import { CardResultsRegion } from "./card-results";
import { FilterSidebar } from "./filter-sidebar";
import { OpenCard } from "./open-card";
import { QuickFilters } from "./quick-filters";
import { useCardFacets } from "./use-card-facets";
import { useCardResults } from "./use-card-results";
import { useCardsQuery } from "./use-cards-query";
import { useColumnCount } from "./use-column-count";
import { useResultsScroll } from "./use-results-scroll";

const CLEARED = { picks: noPicks(), linkOnly: {} };

/** The Cards page (docs/design/CARDS-AND-DECKS-SPEC.md §5). */
export function CardsPage({ latestSet, sets, initial }: CardsPageData) {
  const pageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const openedHere = useRef(false);

  const { query, changeQuery, newSearchRef } = useCardsQuery(latestSet);
  const facets = useCardFacets();
  const view = useCardResults(
    toSearchParams(query, latestSet).toString(),
    initial
  );
  const columns = useColumnCount(pageRef);
  const rememberScroll = useResultsScroll(
    scrollRef,
    view.shown?.search,
    newSearchRef
  );

  const pickedSets = effectiveSets(query, latestSet);
  const filterCount = countFilters(query);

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
              scrollRef={scrollRef}
              onOpen={openCard}
              onClearSearch={() => changeQuery({ q: "" })}
              onClearFilters={() => changeQuery(CLEARED)}
              onAllSets={() => changeQuery({ sets: [] })}
            />
          </div>
        </div>
      </div>
      {query.card && (
        <OpenCard
          cardId={query.card}
          results={view.shown?.results}
          onLoadMore={view.loadMore}
          onNavigate={showCard}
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
