"use client";

import { memo } from "react";
import { CardTile } from "@/components/cards/card-tile";
import { ColorBadge } from "@/components/cards/color-badge";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { CardSearchResult } from "@/lib/validators/cards";
import { useResultCard } from "./use-result-card";

export const CARD_LIST_CLASS =
  "border-border divide-border divide-y overflow-hidden rounded-md border";

/** The stats a card prints. A Leader has Life in place of a cost. */
function statsOf(card: CardSearchResult) {
  return [
    { label: "Life", value: card.type === "Leader" ? card.life : null },
    { label: "Cost", value: card.type === "Leader" ? null : card.cost },
    { label: "Power", value: card.power },
    { label: "Counter", value: card.counter },
  ].filter(({ value }) => value !== null);
}

/** One card in the list (docs/design/CARDS-AND-DECKS-SPEC.md §5.7). */
export const ResultRow = memo(function ResultRow({
  card,
  onOpen,
}: {
  card: CardSearchResult;
  onOpen: (cardId: string) => void;
}) {
  const { imageUrl, tooltip, menuOpen, artMenu } = useResultCard(card);

  return (
    <div
      // The art is the row's button. The rest of the row only widens the
      // target for a pointer.
      onClick={(event) => {
        const { target, currentTarget } = event;
        // Clicks in a control's menu arrive here too, from outside the row.
        if (!(target instanceof Element) || !currentTarget.contains(target))
          return;
        if (!target.closest("button")) onOpen(card.id);
      }}
      data-menu-open={menuOpen || undefined}
      className="group/row data-[menu-open]:bg-surface-2 hover:bg-surface-2 has-[[data-tile-art]:focus-visible]:bg-surface-2 flex cursor-pointer items-center gap-4 px-4 py-3 transition-colors"
    >
      <CardTile
        name={card.name}
        cardId={card.id}
        imageUrl={imageUrl}
        tooltip={tooltip}
        menuOpen={menuOpen}
        onActivate={() => onOpen(card.id)}
        className="w-12 shrink-0"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex min-w-0 items-center gap-4">
          <p className="min-w-0 truncate text-base">
            ({card.id}) <span className="font-semibold">{card.name}</span>
          </p>
          <div className="hidden shrink-0 gap-2 @min-[640px]/cards:flex">
            {card.color.map((color) => (
              <ColorBadge key={color} color={color} />
            ))}
          </div>
          <div className="hidden shrink-0 gap-2 @min-[640px]/cards:flex">
            {card.attribute.map((attribute) => (
              <Badge key={attribute} variant="fact">
                {attribute}
              </Badge>
            ))}
          </div>
          <Badge variant="fact" className="ml-auto shrink-0">
            {card.type}
          </Badge>
        </div>
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex min-w-0 gap-4 overflow-hidden">
            <div className="flex shrink-0 gap-2">
              {statsOf(card).map(({ label, value }) => (
                <Badge key={label} variant="fact">
                  <span className="text-content-tertiary">{label}</span>
                  {value}
                </Badge>
              ))}
            </div>
            <div className="flex min-w-0 gap-2">
              {card.traits.map((trait) => (
                <Badge key={trait} variant="fact">
                  {trait}
                </Badge>
              ))}
            </div>
          </div>
          {artMenu && (
            <div
              className={cn(
                // Taller than the badges, but the row keeps its height.
                "-my-1 ml-auto flex shrink-0 gap-2",
                "opacity-0 transition-opacity duration-150 ease-out group-hover/row:opacity-100 group-has-[:focus-visible]/row:opacity-100 group-data-[menu-open]/row:opacity-100 [@media(hover:none)]:opacity-100"
              )}
            >
              {artMenu}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

/** A blank row while the real one loads. */
export function BlankRow() {
  return (
    <div aria-hidden className="flex items-center gap-4 px-4 py-3">
      <div className="bg-card aspect-card rounded-card motion-safe:animate-blank-card w-12 shrink-0" />
      <div className="flex flex-1 flex-col gap-2">
        <div className="bg-card motion-safe:animate-blank-card h-6 w-1/3 rounded-md" />
        <div className="bg-card motion-safe:animate-blank-card h-6 w-1/2 rounded-md" />
      </div>
    </div>
  );
}
