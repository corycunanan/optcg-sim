"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CardArtMenu } from "@/components/cards/card-art-menu";
import { CardSearchBar } from "@/components/cards/card-search-bar";
import { CardTile } from "@/components/cards/card-tile";
import { useLoadMore } from "@/hooks/use-load-more";
import { usePagedList } from "@/hooks/use-paged-list";
import { useShowBanned } from "@/hooks/use-show-banned";
import { useStableCallback } from "@/hooks/use-stable-callback";
import { apiGet } from "@/lib/api-client";
import { SHOW_BANNED_PARAM } from "@/lib/cards/banned-cards";
import type { SetOption } from "@/lib/cards/set-options";
import type { DeckCardEntry, DeckLeaderEntry } from "@/lib/deck-builder/state";
import { cn } from "@/lib/utils";
import {
  CardPoolResponseSchema,
  SetListResponseSchema,
  type PoolCard,
} from "@/lib/validators/decks";
import {
  CardFiltersButton,
  countFilters,
  NO_FILTERS,
  type CardFilters,
} from "./card-filters";
import { CardStepper } from "./card-stepper";
import { CardGridSkeleton, ListMessage } from "./list-states";
import { poolTooltip } from "./pool-tooltip";

const PAGE_SIZE = 40;
const GRID = "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4";

export interface DeckEditing {
  /** How many more copies of a card the deck takes. */
  roomFor: (card: DeckCardEntry["card"]) => number;
  /** `artUrl` is used only when the card is new to the deck. */
  onAdd: (card: DeckCardEntry["card"], artUrl: string | null) => void;
  onRemove: (cardId: string) => void;
}

/** The left column: search the cards the Leader can use, and add them
 *  (docs/design/CARDS-AND-DECKS-SPEC.md §10.4). */
export function CardFinder({
  leader,
  cards,
  roomFor,
  onAdd,
  onRemove,
  onSetArt,
  className,
}: DeckEditing & {
  leader: DeckLeaderEntry;
  cards: ReadonlyMap<string, DeckCardEntry>;
  onSetArt: (cardId: string, artUrl: string | null) => void;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [picks, setPicks] = useState<CardFilters>(NO_FILTERS);
  const [sets, setSets] = useState<readonly string[]>([]);
  const setOptions = useSetOptions();
  const showBanned = useShowBanned();
  /** Art picked on cards that aren't in the deck yet. */
  const [arts, setArts] = useState<ReadonlyMap<string, string | null>>(
    new Map()
  );

  // A new Leader can turn a picked color into one it doesn't have.
  const filters = {
    ...picks,
    colors: picks.colors.filter((color) => leader.color.includes(color)),
  };

  const params = new URLSearchParams({
    leader: leader.id,
    limit: String(PAGE_SIZE),
  });
  if (query) params.set("q", query);
  if (sets.length > 0 && sets.length < setOptions.length) {
    params.set("set", sets.join(","));
  }
  if (filters.types.length > 0) params.set("type", filters.types.join(","));
  if (filters.colors.length > 0) params.set("color", filters.colors.join(","));
  if (filters.costs.length > 0) params.set("cost", filters.costs.join(","));
  if (showBanned) params.set(SHOW_BANNED_PARAM, "1");
  const url = `/api/cards/pool?${params}`;

  const list = usePagedList(url, CardPoolResponseSchema);
  const { items, failed, failedFirstPage, hasMore, isFirstLoad, isStale } =
    list;
  const marker = useLoadMore({
    onLoadMore: () => void list.loadMore(),
    loaded: items.length,
    disabled: !hasMore || Boolean(failed),
  });

  const scroller = useRef<HTMLDivElement>(null);
  const shownUrl = isStale ? null : url;
  useEffect(() => {
    if (shownUrl) scroller.current?.scrollTo?.({ top: 0 });
  }, [shownUrl]);

  const artOf = (cardId: string) =>
    cards.has(cardId)
      ? cards.get(cardId)!.selectedArtUrl
      : (arts.get(cardId) ?? null);
  const add = useStableCallback((card: PoolCard) =>
    onAdd(card, artOf(card.id))
  );
  const remove = useStableCallback((card: PoolCard) => {
    // Taking the last copy out must not change the art on this tile.
    const artUrl = artOf(card.id);
    setArts((previous) => new Map(previous).set(card.id, artUrl));
    onRemove(card.id);
  });
  const setArt = useStableCallback((card: PoolCard, artUrl: string | null) => {
    if (cards.has(card.id)) onSetArt(card.id, artUrl);
    else setArts((previous) => new Map(previous).set(card.id, artUrl));
  });

  const retryText =
    failed === "too-many-requests"
      ? "Too many searches at once. Wait a moment, then try again."
      : "Check your connection, then try again.";

  return (
    <div className={cn("flex h-full flex-col", className)}>
      <div className="border-border flex shrink-0 items-center gap-3 border-b px-6 py-5">
        <CardSearchBar
          value={query}
          onSearch={setQuery}
          sets={{ options: setOptions, selected: sets, onChange: setSets }}
          className="flex-1"
        />
        <CardFiltersButton
          filters={filters}
          onChange={setPicks}
          leaderColors={leader.color}
        />
      </div>

      <div
        ref={scroller}
        aria-busy={isStale || isFirstLoad}
        className="min-h-0 flex-1 overflow-y-auto px-6 py-5"
      >
        <p role="status" className="sr-only">
          {!isFirstLoad && !isStale && !failed && `${list.total} cards`}
        </p>
        {isFirstLoad && (
          <CardGridSkeleton count={8} className={GRID} label="Loading cards" />
        )}
        {failedFirstPage && (
          <ListMessage
            title="Couldn't load cards"
            text={retryText}
            action="Try again"
            onAction={list.retry}
          />
        )}
        {!isFirstLoad && !isStale && !failed && items.length === 0 && (
          <ListMessage
            title="No cards match."
            action={countFilters(filters) > 0 ? "Clear filters" : undefined}
            onAction={() => setPicks(NO_FILTERS)}
          />
        )}
        {!failedFirstPage && (
          <div
            className={cn(
              GRID,
              "transition-opacity",
              isStale && "opacity-60 delay-300"
            )}
          >
            {items.map((card, index) => (
              <FinderTile
                key={card.id}
                card={card}
                copies={cards.get(card.id)?.quantity ?? 0}
                canAdd={roomFor(card) > 0}
                artUrl={artOf(card.id)}
                tooltipSide={index % 4 >= 2 ? "left" : "right"}
                onAdd={add}
                onRemove={remove}
                onArt={setArt}
              />
            ))}
          </div>
        )}
        {hasMore && !failed && (
          <div ref={marker} className="pt-4">
            <CardGridSkeleton
              count={4}
              className={GRID}
              label="Loading more cards"
            />
          </div>
        )}
        {failed && !failedFirstPage && (
          <ListMessage
            title="Couldn't load more cards."
            text={retryText}
            action="Try again"
            onAction={list.retry}
          />
        )}
      </div>
    </div>
  );
}

const FinderTile = memo(function FinderTile({
  card,
  copies,
  canAdd,
  artUrl,
  tooltipSide,
  onAdd,
  onRemove,
  onArt,
}: {
  card: PoolCard;
  copies: number;
  canAdd: boolean;
  artUrl: string | null;
  tooltipSide: "left" | "right";
  onAdd: (card: PoolCard) => void;
  onRemove: (card: PoolCard) => void;
  onArt: (card: PoolCard, artUrl: string | null) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const tooltip = useMemo(() => poolTooltip(card), [card]);

  return (
    <CardTile
      name={card.name}
      cardId={card.id}
      imageUrl={artUrl ?? card.imageUrl}
      tooltip={tooltip}
      tooltipSide={tooltipSide}
      onActivate={() => onAdd(card)}
      copies={copies}
      menuOpen={menuOpen}
      topControl={
        card.artVariants.length > 0 && (
          <CardArtMenu
            cardName={card.name}
            baseImageUrl={card.imageUrl}
            variants={card.artVariants}
            selectedUrl={artUrl}
            onSelect={(url) => onArt(card, url)}
            open={menuOpen}
            onOpenChange={setMenuOpen}
          />
        )
      }
      bottomControl={
        <CardStepper
          name={card.name}
          copies={copies}
          canAdd={canAdd}
          onAdd={() => onAdd(card)}
          onRemove={() => onRemove(card)}
        />
      }
    />
  );
});

/** The set picker's options. Without them the search still covers all sets. */
function useSetOptions(): readonly SetOption[] {
  const [options, setOptions] = useState<readonly SetOption[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    apiGet("/api/sets", SetListResponseSchema, { signal: controller.signal })
      .then(({ data }) => setOptions(data))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return options;
}
