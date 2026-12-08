"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { CardDb } from "@shared/game-types";
import {
  HIDDEN_PICK_GRID_COLUMNS,
  gridTypeChips,
  gridZoneTabLabel,
  gridZoneTitle,
  hiddenZoneOf,
  pickableFirst,
  sortGridCards,
  type HiddenZone,
} from "@/lib/game/hidden-zone-pick";
import { useZonePosition } from "@/contexts/zone-position-context";
import { cardTransitions } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { CARD_SIZES } from "../card/sizes";
import { PickFanCard } from "./hidden-zone-pick-fan";
import type { HiddenPickSlot, HiddenZonePickState } from "./use-hidden-zone-pick";
import { motionTime } from "@/lib/animation-speed";

/** Grid cells use the board card size token. */
const GRID_CARD = CARD_SIZES.field;
/** Gap between cells, in design px (`gap-3`). */
const GRID_GAP = 12;
/** Room under a card for its eligibility label, in design px. */
const LABEL_ROOM = 32;
/** Inner padding, in design px (`p-4`): room for the lift and the
 *  selected check badge. */
const GRID_PAD = 16;
/** Visible rows before the grid scrolls. */
const VISIBLE_ROWS = 2.5;

export const GRID_W =
  HIDDEN_PICK_GRID_COLUMNS * GRID_CARD.width +
  (HIDDEN_PICK_GRID_COLUMNS - 1) * GRID_GAP +
  2 * GRID_PAD;
const ROW_H = GRID_CARD.height + LABEL_ROOM + GRID_GAP;
const SCROLL_H = Math.round(VISIBLE_ROWS * ROW_H) + GRID_PAD;

/**
 * OPT-1097: a hidden-zone pick of more than 7 cards, in a scrolling grid in
 * the board center (Prompt Spec §6.2): 8 per row, type filter chips, and a
 * count of eligible cards. A trash keeps its newest-first order; a deck is
 * sorted by type, then cost, so the grid never shows the deck's order.
 * Filtering keeps the staged pick.
 *
 * OPT-1100: a pick across two hidden zones (deck and trash) gets one tab
 * per zone, each with a green count of the picks made there (§6.3).
 */
export function HiddenZonePickGrid({
  pick,
  cardDb,
  top,
  sleeveUrl,
  pilePrefix,
  hidden,
}: {
  pick: HiddenZonePickState;
  cardDb: CardDb;
  /** Board-center y in design px. */
  top: number;
  sleeveUrl?: string | null;
  /** Zone prefix of the piles the cards come from ("player", "opponent"). */
  pilePrefix: string;
  hidden: boolean;
}) {
  const zones = pick.pick.zones;
  const [tab, setTab] = useState<HiddenZone>(zones[0] ?? "trash");
  const zone = zones.includes(tab) ? tab : (zones[0] ?? "trash");
  const [filter, setFilter] = useState<string | null>(null);
  const zoneOf = (slot: HiddenPickSlot) =>
    hiddenZoneOf(slot.card, pick.pick.blind);
  const inZone = useMemo(
    () =>
      pick.slots.filter(
        (slot) => hiddenZoneOf(slot.card, pick.pick.blind) === zone
      ),
    [pick.pick.blind, pick.slots, zone]
  );
  // Cards that cannot be picked when the grid opens sink to the bottom.
  const [dimmedAtOpen] = useState(
    () =>
      new Set(
        pick.slots
          .filter((slot) => slot.state === "ineligible")
          .map((slot) => slot.card.instanceId)
      )
  );
  const sorted = useMemo(
    () =>
      pickableFirst(
        sortGridCards(
          inZone.map((slot) => ({ ...slot.card, slot })),
          zone,
          (cardId) => cardDb[cardId]
        ).map((entry) => entry.slot),
        (slot) => dimmedAtOpen.has(slot.card.instanceId)
      ),
    [cardDb, dimmedAtOpen, inZone, zone]
  );
  const typeOf = (slot: HiddenPickSlot) => cardDb[slot.card.cardId]?.type;
  const chips = gridTypeChips(sorted.map(typeOf));
  const activeFilter = chips.some((chip) => chip.type === filter) ? filter : null;
  const shown = activeFilter
    ? sorted.filter((slot) => typeOf(slot) === activeFilter)
    : sorted;
  const eligible = inZone.filter((slot) => slot.state !== "ineligible").length;
  const title = gridZoneTitle(zone, pick.owner);

  // A staged trash pick that is not on screen (another tab, or filtered
  // out) leaves from its pile, not from a cell that is gone (§6.3).
  const zonePos = useZonePosition();
  const shownIds = new Set(shown.map((slot) => slot.card.instanceId));
  const offscreenTrashPicks = pick.slots
    .filter(
      (slot) =>
        slot.state === "selected" &&
        slot.card.zone === "TRASH" &&
        !shownIds.has(slot.card.instanceId)
    )
    .map((slot) => slot.card.instanceId)
    .join(",");
  useEffect(() => {
    if (!offscreenTrashPicks) return;
    for (const id of offscreenTrashPicks.split(",")) {
      zonePos.registerCard(id, `${pilePrefix}-trash`);
    }
  }, [offscreenTrashPicks, pilePrefix, zonePos]);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-20 flex justify-center"
      style={{ top, height: 0 }}
      data-testid="hidden-pick-grid"
      data-hidden={hidden ? "true" : undefined}
    >
      <AnimatePresence>
        {!hidden && (
          <motion.div
            key="grid"
            role="group"
            aria-label={
              zones.length > 1
                ? `${title} and more: ${eligible} eligible here`
                : `${title}: ${eligible} eligible`
            }
            className="bg-gb-surface/95 border-gb-border-strong pointer-events-auto absolute rounded-lg border shadow-lg"
            style={{ width: GRID_W, top: -(SCROLL_H + 56) / 2 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={cardTransitions.zoneExit}
          >
            <div className="flex items-center gap-2 px-4 pt-3 pb-2">
              {zones.length > 1 ? (
                <div role="tablist" aria-label="Zones" className="mr-auto flex items-center gap-2">
                  {zones.map((z) => {
                    const on = z === zone;
                    const picked = pick.slots.filter(
                      (slot) => slot.state === "selected" && zoneOf(slot) === z
                    ).length;
                    return (
                      <button
                        key={z}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        data-testid="hidden-pick-tab"
                        data-zone={z}
                        onClick={() => {
                          setTab(z);
                          setFilter(null);
                        }}
                        className={cn(
                          "flex items-center gap-2 rounded-md border-b-4 px-2 text-base font-semibold whitespace-nowrap transition-colors focus-visible:ring-4 focus-visible:ring-gb-signal-eligible focus-visible:outline-none",
                          on
                            ? "border-gb-accent-amber text-gb-text-bright"
                            : "text-gb-text-subtle hover:text-gb-text-bright border-transparent"
                        )}
                      >
                        {gridZoneTabLabel(z)}
                        {picked > 0 && (
                          <span
                            data-testid="hidden-pick-tab-count"
                            aria-label={`${picked} picked`}
                            className="bg-gb-signal-selected text-gb-bg rounded px-2 text-base font-semibold"
                          >
                            {picked}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <span className="text-gb-text-subtle text-base font-medium">
                    · {eligible} eligible
                  </span>
                </div>
              ) : (
                <span className="text-gb-text-bright mr-auto text-base font-semibold">
                  {title}
                  <span className="text-gb-text-subtle font-medium"> · {eligible} eligible</span>
                </span>
              )}
              <div role="group" aria-label="Filter by card type" className="flex gap-2">
                {chips.map((chip) => {
                  const on = activeFilter === chip.type;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      aria-pressed={on}
                      data-testid="hidden-pick-chip"
                      onClick={() => setFilter(chip.type)}
                      className={cn(
                        "rounded-md border px-2 text-base font-semibold whitespace-nowrap transition-colors focus-visible:ring-4 focus-visible:ring-gb-signal-eligible focus-visible:outline-none",
                        on
                          ? "bg-gb-accent-amber border-gb-accent-amber text-gb-bg"
                          : "border-gb-border text-gb-text-subtle hover:text-gb-text-bright"
                      )}
                    >
                      {chip.label} <span className="opacity-70">{chip.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div
              data-testid="hidden-pick-grid-scroll"
              className="overflow-y-auto overscroll-contain"
              style={{ height: SCROLL_H }}
            >
              <motion.div
                layout
                className="grid gap-3 p-4"
                style={{
                  gridTemplateColumns: `repeat(${HIDDEN_PICK_GRID_COLUMNS}, ${GRID_CARD.width}px)`,
                }}
              >
                <AnimatePresence initial={false}>
                  {shown.map((slot) => (
                    <motion.div
                      key={slot.card.instanceId}
                      layout
                      initial={{ opacity: 0, scale: 0.5 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.5 }}
                      transition={{ duration: motionTime(0.26), ease: [0.2, 0, 0, 1] }}
                      style={{ width: GRID_CARD.width, height: GRID_CARD.height + LABEL_ROOM }}
                    >
                      <div style={{ width: GRID_CARD.width, height: GRID_CARD.height }}>
                        <PickFanCard
                          slot={slot}
                          cardDb={cardDb}
                          sleeveUrl={sleeveUrl}
                          orderStep={false}
                          kept={false}
                          grabbed={false}
                          dragging={false}
                          labelFor="ineligible"
                          onToggle={() => pick.toggle(slot.card.instanceId)}
                        />
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
