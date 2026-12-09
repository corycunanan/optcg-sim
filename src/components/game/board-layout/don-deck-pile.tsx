"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Card, CardCountBadge } from "../card";
import { getBoardZoneLabel } from "./accessibility";
import {
  DON_DECK_CARD_H,
  DON_DECK_CARD_W,
  SQUARE,
  donDeckFanStep,
} from "./constants";
import { PileReceipt } from "./pile-receipt";
import { ZoneRef } from "./zone-ref";

/** Left edge of each DON!! deck back, by fan index, in the column. */
export function donDeckFanLefts(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [(SQUARE - DON_DECK_CARD_W) / 2];
  const step = donDeckFanStep(count);
  return Array.from({ length: count }, (_, i) => i * step);
}

/**
 * The DON!! deck (rule 3-3-2) as a fan of small DON!! backs laid side by side
 * across the Life column (OPT-1085, BOARD-LAYOUT-SPEC §4). The fan always
 * spans the column's 112 px, so its spacing tells how many DON!! are left at
 * a glance. Your top card is on the left; the opponent's fan is mirrored, top
 * card on the right. DON!! Phase placements leave from the top card and
 * returns land on it, because the zone resolves to that card's footprint.
 * It shows the DON!! back and a count, the open information the rules allow.
 */
export function DonDeckPile({
  count,
  arrivingCount = 0,
  zoneKey,
  mirrored = false,
  donBackUrl,
  style,
}: {
  count: number;
  arrivingCount?: number;
  zoneKey: string;
  /** The opponent's fan: top card on the right. */
  mirrored?: boolean;
  /** The player's chosen DON!! back; null keeps the default DON!! back. */
  donBackUrl?: string | null;
  style: CSSProperties;
}) {
  const visibleCount = Math.max(0, count - arrivingCount);
  const lefts = donDeckFanLefts(visibleCount);
  // Fan index of the top card, and where flights resolve the deck to.
  const topIndex = mirrored ? visibleCount - 1 : 0;
  const farIndex = mirrored ? 0 : visibleCount - 1;
  const topLeft = lefts[topIndex] ?? (SQUARE - DON_DECK_CARD_W) / 2;

  return (
    <div
      role="group"
      aria-label={getBoardZoneLabel(
        zoneKey,
        "DON!! deck",
        `${visibleCount} DON!!`,
      )}
      style={{ ...style, width: SQUARE, height: DON_DECK_CARD_H }}
    >
      {lefts.map((left, i) => (
        <div
          key={i}
          aria-hidden
          className="absolute top-0"
          style={{
            left,
            // The top card is drawn over the rest.
            zIndex: mirrored ? i + 1 : visibleCount - i,
          }}
        >
          {i === topIndex ? (
            <Card
              variant="trash"
              size="donDeck"
              faceDown
              donBack
              sleeveUrl={donBackUrl}
              interaction={{ tooltipDisabled: true }}
            />
          ) : (
            // Cards under the top one show only a strip: a plain DON!! back
            // without the mark, so the fan doesn't repeat it in slivers. A
            // chosen DON!! back shows its image, like the sleeved deck.
            <div
              className="overflow-hidden rounded-card border border-gb-accent-amber/40 bg-gb-board-dark"
              style={{ width: DON_DECK_CARD_W, height: DON_DECK_CARD_H }}
            >
              {donBackUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={donBackUrl}
                  alt=""
                  className="h-full w-full object-cover"
                  draggable={false}
                />
              )}
            </div>
          )}
        </div>
      ))}
      <ZoneRef
        zoneKey={zoneKey}
        className="pointer-events-none absolute top-0"
        style={{
          left: topLeft,
          width: DON_DECK_CARD_W,
          height: DON_DECK_CARD_H,
          zIndex: visibleCount + 1,
        }}
      >
        <PileReceipt visibleCount={visibleCount}>
          <div style={{ width: DON_DECK_CARD_W, height: DON_DECK_CARD_H }} />
        </PileReceipt>
      </ZoneRef>
      {visibleCount > 0 && (
        // The count sits inside the card at the far end from the top card.
        <div
          aria-hidden
          className="pointer-events-none absolute top-0"
          style={{
            left: lefts[farIndex],
            width: DON_DECK_CARD_W,
            height: DON_DECK_CARD_H,
            zIndex: visibleCount + 2,
          }}
        >
          <span
            data-don-deck-count
            className={cn("absolute bottom-1", mirrored ? "left-1" : "right-1")}
          >
            <CardCountBadge count={visibleCount} />
          </span>
        </div>
      )}
    </div>
  );
}
