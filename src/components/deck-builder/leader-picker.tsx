"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Download } from "lucide-react";
import { CardArtMenu } from "@/components/cards/card-art-menu";
import { CardSearchBar } from "@/components/cards/card-search-bar";
import { CardTile } from "@/components/cards/card-tile";
import { Button, Tooltip } from "@/components/ui";
import { useShowBanned } from "@/hooks/use-show-banned";
import { useStableCallback } from "@/hooks/use-stable-callback";
import { apiGet } from "@/lib/api-client";
import { SHOW_BANNED_PARAM } from "@/lib/cards/banned-cards";
import { COLORS, COLOR_SWATCH_CLASSES } from "@/lib/cards/colors-ui";
import { cn } from "@/lib/utils";
import {
  LeaderListResponseSchema,
  type PoolCard,
} from "@/lib/validators/decks";
import { CardGridSkeleton, ListMessage } from "./list-states";
import { poolTooltip } from "./pool-tooltip";

function matches(card: PoolCard, query: string): boolean {
  const text = query.toLowerCase();
  return [card.name, card.effectText, card.triggerText ?? "", ...card.traits]
    .concat(card.id)
    .some((field) => field.toLowerCase().includes(text));
}

/** The builder's first screen, and Change Leader (spec §10.3). */
export function LeaderPicker({
  currentId,
  currentArtUrl,
  onPick,
  onCurrentArt,
  onBack,
  onImport,
}: {
  currentId: string | null;
  currentArtUrl: string | null;
  onPick: (leader: PoolCard, artUrl: string | null) => void;
  /** The deck's own Leader changes art right away. */
  onCurrentArt: (artUrl: string | null) => void;
  onBack?: () => void;
  onImport: () => void;
}) {
  const [leaders, setLeaders] = useState<PoolCard[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const showBanned = useShowBanned();
  const [query, setQuery] = useState("");
  const [colors, setColors] = useState<readonly string[]>([]);
  const [arts, setArts] = useState<ReadonlyMap<string, string | null>>(
    new Map()
  );

  useEffect(() => {
    const controller = new AbortController();
    apiGet(
      `/api/cards/leaders${showBanned ? `?${SHOW_BANNED_PARAM}=1` : ""}`,
      LeaderListResponseSchema,
      { signal: controller.signal }
    ).then(
      ({ data }) => setLeaders(data),
      () => {
        if (!controller.signal.aborted) setFailed(true);
      }
    );
    return () => controller.abort();
  }, [attempt, showBanned]);

  const shown = useMemo(
    () =>
      (leaders ?? []).filter(
        (card) =>
          (query === "" || matches(card, query)) &&
          (colors.length === 0 ||
            card.color.some((color) => colors.includes(color)))
      ),
    [leaders, query, colors]
  );

  const artOf = (id: string) =>
    id === currentId ? currentArtUrl : (arts.get(id) ?? null);
  const pick = useStableCallback((card: PoolCard) =>
    onPick(card, artOf(card.id))
  );
  const setArt = useStableCallback((id: string, artUrl: string | null) => {
    if (id === currentId) onCurrentArt(artUrl);
    else setArts((previous) => new Map(previous).set(id, artUrl));
  });

  return (
    <div className="flex h-full flex-col">
      <div className="border-border flex shrink-0 flex-wrap items-center gap-3 border-b px-8 py-5">
        {onBack && (
          <Button size="md" elevation="flat" onClick={onBack}>
            <ArrowLeft aria-hidden />
            Back to deck
          </Button>
        )}
        <CardSearchBar
          value={query}
          onSearch={setQuery}
          placeholder="Search Leaders"
          className="min-w-60 flex-1"
        />
        <div role="group" aria-label="Colors" className="flex flex-wrap gap-2">
          {COLORS.map((color) => {
            const isOn = colors.includes(color);
            return (
              <button
                key={color}
                type="button"
                aria-pressed={isOn}
                onClick={() =>
                  setColors(
                    isOn
                      ? colors.filter((other) => other !== color)
                      : [...colors, color]
                  )
                }
                className={cn(
                  "focus-visible:outline-border-focus flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2",
                  isOn
                    ? "border-gold-500 bg-accent-soft"
                    : "border-border bg-card hover:bg-secondary"
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-3 rounded border",
                    COLOR_SWATCH_CLASSES[color]
                  )}
                />
                {color}
              </button>
            );
          })}
        </div>
        <Tooltip content="Import deck list">
          <Button
            size="icon-md"
            aria-label="Import deck list"
            onClick={onImport}
          >
            <Download aria-hidden />
          </Button>
        </Tooltip>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
        <p role="status" className="sr-only">
          {leaders && `${shown.length} Leaders`}
        </p>
        {!leaders && !failed && (
          <CardGridSkeleton
            count={12}
            className={GRID}
            label="Loading Leaders"
          />
        )}
        {failed && (
          <ListMessage
            title="Couldn't load Leaders"
            text="Check your connection, then try again."
            action="Try again"
            onAction={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          />
        )}
        {leaders && shown.length === 0 && (
          <ListMessage
            title="No Leaders match"
            action="Clear search"
            onAction={() => {
              setQuery("");
              setColors([]);
            }}
          />
        )}
        <div className={GRID}>
          {shown.map((card, index) => (
            <LeaderTile
              key={card.id}
              card={card}
              artUrl={artOf(card.id)}
              isCurrent={card.id === currentId}
              tooltipSide={index % 6 >= 4 ? "left" : "right"}
              onPick={pick}
              onArt={setArt}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

const GRID = "grid grid-cols-2 gap-5 sm:grid-cols-4 lg:grid-cols-6";

const LeaderTile = memo(function LeaderTile({
  card,
  artUrl,
  isCurrent,
  tooltipSide,
  onPick,
  onArt,
}: {
  card: PoolCard;
  artUrl: string | null;
  isCurrent: boolean;
  tooltipSide: "left" | "right";
  onPick: (card: PoolCard) => void;
  onArt: (id: string, artUrl: string | null) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const tooltip = useMemo(() => poolTooltip(card), [card]);

  return (
    <CardTile
      name={isCurrent ? `${card.name}, current Leader` : card.name}
      cardId={card.id}
      imageUrl={artUrl ?? card.imageUrl}
      tooltip={tooltip}
      tooltipSide={tooltipSide}
      onActivate={() => onPick(card)}
      menuOpen={menuOpen}
      topControl={
        card.artVariants.length > 0 && (
          <CardArtMenu
            cardName={card.name}
            baseImageUrl={card.imageUrl}
            variants={card.artVariants}
            selectedUrl={artUrl}
            onSelect={(url) => onArt(card.id, url)}
            open={menuOpen}
            onOpenChange={setMenuOpen}
          />
        )
      }
      className={cn(
        isCurrent && "ring-primary ring-offset-background ring-2 ring-offset-2"
      )}
    />
  );
});
