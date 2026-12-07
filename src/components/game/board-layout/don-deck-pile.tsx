"use client";

import type { CSSProperties } from "react";
import { Card } from "../card";
import { getBoardZoneLabel } from "./accessibility";
import { BOARD_CARD_H, BOARD_CARD_W } from "./constants";
import { PileReceipt } from "./pile-receipt";
import { ZoneRef } from "./zone-ref";

/**
 * The DON!! deck as a face-down pile under the Life zone (OPT-1057, rule
 * 3-3-2). It gives DON!! Phase placement a visible source and DON!! returns a
 * visible destination, so DON!! travel to and from it instead of popping in
 * place. It shows the DON!! back and a count, the open information the rules
 * allow.
 */
export function DonDeckPile({
  count,
  arrivingCount = 0,
  zoneKey,
  style,
}: {
  count: number;
  arrivingCount?: number;
  zoneKey: string;
  style: CSSProperties;
}) {
  const visibleCount = Math.max(0, count - arrivingCount);

  return (
    <ZoneRef
      zoneKey={zoneKey}
      style={style}
      role="group"
      aria-label={getBoardZoneLabel(
        zoneKey,
        "DON!! deck",
        `${visibleCount} DON!!`,
      )}
    >
      <PileReceipt visibleCount={visibleCount}>
        {visibleCount > 0 ? (
          <Card
            variant="trash"
            faceDown
            donBack
            overlays={{ countBadge: visibleCount }}
            interaction={{ tooltipDisabled: true }}
          />
        ) : (
          <div aria-hidden style={{ width: BOARD_CARD_W, height: BOARD_CARD_H }} />
        )}
      </PileReceipt>
    </ZoneRef>
  );
}
