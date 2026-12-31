"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import type { DeckCardEntry, DeckLeaderEntry } from "@/lib/deck-builder/state";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DeckBuilderCardModal } from "./deck-builder-card-modal";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api-client";
import {
  CardSearchResponseSchema,
  type CardSearchResult,
} from "@/lib/validators/cards";
import {
  CardInfoPanel,
  TooltipContent,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from "@/components/ui";
import {
  MIN_SUBSTRING_SEARCH_LENGTH,
  isSubstringSearchQueryTooShort,
  normalizeSubstringSearchQuery,
} from "@/lib/search-query";
import {
  collectDeckRestrictionRules,
  isCardAllowedByDeckRestrictionRules,
} from "@/lib/deck-builder/validation";
import { COLORS } from "@/lib/cards/colors-ui";
import { ColorChipToggle } from "@/components/cards/color-chip";

interface DeckBuilderSearchProps {
  onAddCard: (card: DeckCardEntry["card"]) => void;
  onRemoveCard: (cardId: string) => void;
  onSetArtVariant: (cardId: string, artUrl: string | null) => void;
  deckCards: Map<string, DeckCardEntry>;
  leader: DeckLeaderEntry | null;
}

const TYPES = ["Leader", "Character", "Event", "Stage"];

export function DeckBuilderSearch({
  onAddCard,
  onRemoveCard,
  onSetArtVariant,
  deckCards,
  leader,
}: DeckBuilderSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  // Starts true: the mount-time debounce always fires a fetch, and the empty
  // state must not flash "No cards match" before that first result lands.
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [activeColors, setActiveColors] = useState<string[]>([]);
  const [activeType, setActiveType] = useState<string>("Leader");
  const [costMin, setCostMin] = useState("");
  const [costMax, setCostMax] = useState("");
  const [inspectCard, setInspectCard] = useState<CardSearchResult | null>(null);
  const [pendingArtVariants, setPendingArtVariants] = useState<
    Map<string, string | null>
  >(new Map());
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);

  const fetchCards = useCallback(
    async (
      searchQuery: string,
      searchPage: number,
      colors: string[],
      type: string,
      cMin: string,
      cMax: string
    ) => {
      setIsLoading(true);
      const params = new URLSearchParams();
      if (searchQuery) params.set("q", searchQuery);
      if (colors.length) params.set("color", colors.join(","));
      if (type) params.set("type", type);
      if (cMin) params.set("costMin", cMin);
      if (cMax) params.set("costMax", cMax);
      params.set("page", String(searchPage));
      params.set("limit", "40");
      params.set("sort", "cost");
      params.set("order", "asc");

      try {
        const json = await apiGet(
          `/api/cards?${params.toString()}`,
          CardSearchResponseSchema,
        );
        setResults(json.data || []);
        setTotal(json.pagination.total);
        setLoadFailed(false);
      } catch {
        setResults([]);
        setTotal(0);
        setLoadFailed(true);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    clearTimeout(debounceRef.current);
    if (isSubstringSearchQueryTooShort(query)) {
      setPage(1);
      setResults([]);
      setTotal(0);
      setLoadFailed(false);
      setIsLoading(false);
      return;
    }
    debounceRef.current = setTimeout(() => {
      setPage(1);
      fetchCards(
        normalizeSubstringSearchQuery(query),
        1,
        activeColors,
        activeType,
        costMin,
        costMax,
      );
    }, 300);
    return () => clearTimeout(debounceRef.current);
  }, [query, activeColors, activeType, costMin, costMax, fetchCards]);

  useEffect(() => {
    if (page > 1) {
      fetchCards(query, page, activeColors, activeType, costMin, costMax);
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  // When a leader is selected/changed, auto-filter to their compatible colors
  const leaderColors = useMemo(() => leader?.color ?? [], [leader]);
  // Rules depend only on the leader — don't re-parse its schema per card per render
  const leaderRestrictionRules = useMemo(
    () => (leader ? collectDeckRestrictionRules(leader) : []),
    [leader]
  );
  const leaderColorsKey = useMemo(() => leaderColors.join(","), [leaderColors]);
  const prevLeaderColorsKeyRef = useRef("");
  useEffect(() => {
    if (
      leaderColorsKey !== "" &&
      leaderColorsKey !== prevLeaderColorsKeyRef.current
    ) {
      prevLeaderColorsKeyRef.current = leaderColorsKey;
      setActiveColors(leaderColors);
      setActiveType(""); // switch from Leader type filter to all types
    }
  }, [leaderColorsKey, leaderColors]);

  const toggleColor = (c: string) => {
    setActiveColors((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
    );
  };

  const totalPages = Math.ceil(total / 40);
  const queryTooShort = isSubstringSearchQueryTooShort(query);

  return (
    <>
      <div className="flex h-full flex-col">
        {/* Search input */}
        <div className="px-3 pt-3">
          <Input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search names, effects, traits (3+ letters)"
          />
        </div>

        {/* Filters */}
        <div className="space-y-2 px-3 py-2">
          {/* Color filters */}
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <ColorChipToggle
                key={c}
                color={c}
                pressed={activeColors.includes(c)}
                onPressedChange={() => toggleColor(c)}
              />
            ))}
          </div>

          {/* Type + Cost filters */}
          <div className="flex items-center gap-2">
            <select
              value={activeType}
              onChange={(e) => setActiveType(e.target.value)}
              className="border-border bg-card text-content-secondary focus:border-border-focus rounded-md border px-2 py-1 text-sm focus:outline-none"
            >
              <option value="">All Types</option>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1">
              <Input
                type="number"
                min={0}
                max={10}
                placeholder="Min"
                value={costMin}
                onChange={(e) => setCostMin(e.target.value)}
                className="h-7 w-14 px-2"
              />
              <span className="text-content-tertiary text-sm">-</span>
              <Input
                type="number"
                min={0}
                max={10}
                placeholder="Max"
                value={costMax}
                onChange={(e) => setCostMax(e.target.value)}
                className="h-7 w-14 px-2"
              />
              <span className="text-content-tertiary text-sm">Cost</span>
            </div>
          </div>
        </div>

        {/* Results count */}
        <div className="text-content-tertiary px-3 pb-1 text-sm">
          {queryTooShort
            ? `Enter at least ${MIN_SUBSTRING_SEARCH_LENGTH} characters`
            : isLoading
              ? "Searching…"
              : loadFailed
                ? ""
                : `${total.toLocaleString()} cards`}
        </div>

        {/* Results grid */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 pb-3">
          {/* Search failure ≠ zero results — say which one happened */}
          {loadFailed && !isLoading && (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-error">
                Couldn&rsquo;t load cards
              </p>
              <p className="text-content-tertiary mt-1 text-sm">
                Check your connection, then retry.
              </p>
              <button
                onClick={() =>
                  fetchCards(
                    query,
                    page,
                    activeColors,
                    activeType,
                    costMin,
                    costMax
                  )
                }
                className="border-border text-content-secondary hover:bg-secondary hover:text-content-primary mt-4 rounded-md border px-3 py-1 text-sm font-medium transition-colors"
              >
                Retry
              </button>
            </div>
          )}
          {!queryTooShort &&
            !loadFailed &&
            !isLoading &&
            results.length === 0 && (
              <div className="py-10 text-center">
                <p className="text-content-tertiary text-sm">No cards match</p>
                <p className="text-content-tertiary mt-1 text-sm">
                  Try a different search or clear some filters.
                </p>
              </div>
            )}
          <TooltipProvider delayDuration={200} disableHoverableContent>
            <div className="grid grid-cols-3 gap-2">
              {results.map((card) => {
                const inDeck = deckCards.get(card.id);
                const qtyInDeck = inDeck?.quantity || 0;
                const isLeaderColor =
                  leaderColors.length === 0 ||
                  card.color.some((c) => leaderColors.includes(c)) ||
                  card.type === "Leader";
                const isLeaderRestrictionAllowed =
                  card.type === "Leader" ||
                  isCardAllowedByDeckRestrictionRules(
                    leaderRestrictionRules,
                    card
                  );

                return (
                  <TooltipRoot key={card.id}>
                    <TooltipTrigger asChild>
                      <button
                        aria-label={`Inspect ${card.name}`}
                        onClick={() => setInspectCard(card)}
                        className={cn(
                          // Card register (ELEVATION-LANGUAGE §When you add a
                          // surface): `shadow-sm` at rest → `shadow-md` on
                          // hover. The altitude step is the whole hover — the
                          // inner image zoom that used to run alongside it was
                          // a second register on the same interaction, the
                          // same stack `CardGrid` unwound in OPT-693.
                          // The tile is a framed panel around a card — art
                          // plus an info strip — so it is chrome and keeps the
                          // 2px corner its cast traces. The card silhouette
                          // lives on the art crop inside it (SHAPE-LANGUAGE
                          // §The card radius).
                          "bg-card relative overflow-hidden rounded-md border text-left shadow-sm transition-all duration-150 hover:shadow-md active:scale-[0.97]",
                          qtyInDeck > 0
                            ? "border-border-focus"
                            : "border-border",
                          (!isLeaderColor || !isLeaderRestrictionAllowed) &&
                            "opacity-40"
                        )}
                      >
                        <div className="aspect-card rounded-card relative w-full overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={card.imageUrl}
                            alt={card.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                          {qtyInDeck > 0 && (
                            <div className="bg-primary text-primary-foreground absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded text-sm font-semibold">
                              {qtyInDeck}
                            </div>
                          )}
                        </div>
                        {/* Mini info */}
                        <div className="px-2 py-1">
                          <p className="text-content-primary truncate text-sm leading-tight font-semibold">
                            {card.name}
                          </p>
                          <div className="flex items-center gap-1">
                            <span className="text-content-tertiary text-sm">
                              {card.id}
                            </span>
                          </div>
                        </div>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      className="w-72 max-w-none border-0 bg-transparent p-0"
                    >
                      <CardInfoPanel
                        name={card.name}
                        cardType={card.type}
                        cardId={card.id}
                        cost={card.cost}
                        power={card.power}
                        counter={card.counter}
                        life={card.life}
                        colors={card.color}
                        traits={card.traits}
                        attribute={card.attribute}
                        effectText={card.effectText}
                        triggerText={card.triggerText}
                      />
                    </TooltipContent>
                  </TooltipRoot>
                );
              })}
            </div>
          </TooltipProvider>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-3 flex items-center justify-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Previous page"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                ←
              </Button>
              <span className="text-content-tertiary px-2 text-sm tabular-nums">
                {page} / {totalPages}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Next page"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
              >
                →
              </Button>
            </div>
          )}
        </div>
      </div>

      {inspectCard && (
        <DeckBuilderCardModal
          cardId={inspectCard.id}
          isLeader={inspectCard.type === "Leader"}
          quantityInDeck={
            inspectCard.type === "Leader"
              ? 0
              : deckCards.get(inspectCard.id)?.quantity || 0
          }
          selectedArtUrl={
            deckCards.get(inspectCard.id)?.selectedArtUrl ??
            pendingArtVariants.get(inspectCard.id) ??
            null
          }
          onAdd={(card) => {
            onAddCard(card);
            const pendingArt = pendingArtVariants.get(card.id);
            if (pendingArt) onSetArtVariant(card.id, pendingArt);
          }}
          onRemove={() => onRemoveCard(inspectCard.id)}
          onSetArtVariant={(artUrl) => {
            setPendingArtVariants((prev) =>
              new Map(prev).set(inspectCard.id, artUrl)
            );
            if (deckCards.has(inspectCard.id))
              onSetArtVariant(inspectCard.id, artUrl);
          }}
          onClose={() => setInspectCard(null)}
        />
      )}
    </>
  );
}
