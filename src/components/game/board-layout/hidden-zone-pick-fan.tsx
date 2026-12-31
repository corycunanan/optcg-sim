"use client";

import React, {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import type { CardDb } from "@shared/game-types";
import { useZonePosition } from "@/contexts/zone-position-context";
import { fanSlotPoses, type FanSlotPose } from "@/lib/game/deck-look";
import {
  HIDDEN_PICK_FAN_MAX,
  pickCardZoneKey,
  type HiddenZone,
} from "@/lib/game/hidden-zone-pick";
import {
  cardStagger,
  cardTransitions,
  pickCardFilter,
  pickLabelIn,
  pickSettleDelay,
  pickStateTransition,
  pickStateTransitionAfter,
} from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Card } from "../card";
import { CARD_SIZES } from "../card/sizes";
import { FIELD_W } from "./constants";
import type { HiddenPickSlot, HiddenZonePickState } from "./use-hidden-zone-pick";
import { motionTime } from "@/lib/animation-speed";

/** Fan cards use the modal size token (about 1.5× a board card). */
export const PICK_FAN_CARD = CARD_SIZES.modal;
/** Widest the fan may spread, in design px. Matches the look fan's
 *  (`deck-look-fan.tsx`), so a pick over a look keeps every card's pose. */
export const PICK_FAN_MAX_W = FIELD_W;
/** How far a kept card rises out of the row in the order step. */
const KEPT_LIFT_PX = 28;
/** Gap between rows of a blind fan, in design px. */
const ROW_GAP_PX = 24;
/** Labels fade in this far apart as their cards arrive (OPT-1128). */
const PICK_LABEL_STAGGER_MS = 30;
/** A pointer must travel this far (design px) before a press becomes a drag. */
const DRAG_THRESHOLD_PX = 6;

/* ── Reorder by drag and by keyboard ─────────────────────────────── */

export interface FanReorder {
  /** Card being dragged, and how far it has moved in design px. */
  drag: { id: string; dx: number } | null;
  /** Card picked up by keyboard. */
  grabbed: string | null;
  /** Row order to lay out now: the order with a drag in progress applied. */
  order: string[];
  onPointerDown: (id: string, event: React.PointerEvent<HTMLElement>) => void;
  onKeyDown: (id: string, event: React.KeyboardEvent<HTMLElement>) => boolean;
  /** Screen-reader line for the latest move. */
  announcement: string;
}

/**
 * Drag a card along the fan's row to set the order (Prompt Spec §6.2), or
 * pick it up with Enter or Space and move it with the arrow keys.
 */
export function useFanReorder({
  enabled,
  order,
  step,
  move,
  nameOf,
}: {
  enabled: boolean;
  order: readonly string[];
  /** Distance between neighbouring cards, in design px. */
  step: number;
  move: (id: string, toIndex: number) => void;
  nameOf: (id: string) => string;
}): FanReorder {
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null);
  const [grabbed, setGrabbed] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const dragRef = useRef<{
    id: string;
    startX: number;
    scale: number;
    moved: boolean;
  } | null>(null);

  const targetIndex = useCallback(
    (id: string, dx: number) => {
      const from = order.indexOf(id);
      if (from === -1 || step <= 0) return from;
      return Math.max(0, Math.min(order.length - 1, from + Math.round(dx / step)));
    },
    [order, step]
  );

  const onPointerDown = useCallback(
    (id: string, event: React.PointerEvent<HTMLElement>) => {
      if (!enabled || event.button !== 0) return;
      const target = event.currentTarget;
      const rect = target.getBoundingClientRect();
      // Screen px per design px: the board is scaled and zoomed.
      const scale = rect.width / PICK_FAN_CARD.width || 1;
      dragRef.current = { id, startX: event.clientX, scale, moved: false };
      const handleMove = (moveEvent: PointerEvent) => {
        const current = dragRef.current;
        if (!current) return;
        const dx = (moveEvent.clientX - current.startX) / current.scale;
        if (!current.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
        current.moved = true;
        setDrag({ id: current.id, dx });
      };
      const finish = (endEvent: PointerEvent) => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        const current = dragRef.current;
        dragRef.current = null;
        setDrag(null);
        if (!current?.moved || endEvent.type === "pointercancel") return;
        const dx = (endEvent.clientX - current.startX) / current.scale;
        const to = targetIndex(current.id, dx);
        move(current.id, to);
        setAnnouncement(
          `${nameOf(current.id)} moved to position ${to + 1} of ${order.length}.`
        );
      };
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    },
    [enabled, move, nameOf, order.length, targetIndex]
  );

  const onKeyDown = useCallback(
    (id: string, event: React.KeyboardEvent<HTMLElement>): boolean => {
      if (!enabled) return false;
      const at = order.indexOf(id);
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (grabbed === id) {
          setGrabbed(null);
          setAnnouncement(`${nameOf(id)} dropped at position ${at + 1} of ${order.length}.`);
        } else {
          setGrabbed(id);
          setAnnouncement(
            `${nameOf(id)} picked up at position ${at + 1} of ${order.length}. Use the arrow keys to move it, Enter to drop.`
          );
        }
        return true;
      }
      if (grabbed !== id) return false;
      if (event.key === "Escape") {
        // Drops the card where it is; the staged order is kept.
        event.preventDefault();
        event.stopPropagation();
        setGrabbed(null);
        setAnnouncement(`${nameOf(id)} dropped at position ${at + 1} of ${order.length}.`);
        return true;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const to = Math.max(
          0,
          Math.min(order.length - 1, at + (event.key === "ArrowLeft" ? -1 : 1))
        );
        if (to !== at) {
          move(id, to);
          setAnnouncement(`${nameOf(id)} moved to position ${to + 1} of ${order.length}.`);
        }
        return true;
      }
      return false;
    },
    [enabled, grabbed, move, nameOf, order]
  );

  let laidOut = [...order];
  if (drag) {
    const to = targetIndex(drag.id, drag.dx);
    laidOut = laidOut.filter((id) => id !== drag.id);
    laidOut.splice(to, 0, drag.id);
  }

  return {
    drag,
    grabbed: enabled ? grabbed : null,
    order: laidOut,
    onPointerDown,
    onKeyDown,
    announcement,
  };
}

/* ── One card of a pick ─────────────────────────────────────────── */

/**
 * A fan card that can be picked (Prompt Spec §6.1, §6.2): the selected
 * card carries the green ring and check, eligible cards no ring,
 * cards that cannot be picked fade and desaturate. The eligibility label
 * sits under the card.
 */
export function PickFanCard({
  slot,
  cardDb,
  sleeveUrl,
  orderStep,
  kept,
  grabbed,
  dragging,
  positionLabel,
  onToggle,
  onKeyDown,
  onPointerDown,
  labelFor = "all",
  labelDelay = 0,
  settleDelay = 0,
}: {
  slot: HiddenPickSlot;
  cardDb: CardDb;
  sleeveUrl?: string | null;
  orderStep: boolean;
  /** Order step: this card was kept and leaves the fan after Confirm. */
  kept: boolean;
  grabbed: boolean;
  dragging: boolean;
  /** Order step: "Position 2 of 4". */
  positionLabel?: string;
  onToggle: () => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLElement>) => boolean;
  onPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  /** Which cards show their label: every card (fan), or only those that
   *  cannot be picked (grid, Prompt Spec §6.2). */
  labelFor?: "all" | "ineligible";
  /** Seconds before the label fades in (OPT-1128): labels follow their
   *  cards in, 30ms apart. */
  labelDelay?: number;
  /** Seconds after mount before the pick state applies: a card that
   *  cannot be picked lands bright, then dims and desaturates. */
  settleDelay?: number;
}) {
  const descriptionId = useId();
  const [settling, setSettling] = useState(settleDelay > 0);
  const zonePos = useZonePosition();
  const instanceId = slot.card.instanceId;
  // A card picked from the trash leaves from where it was shown (OPT-1097):
  // the registry keeps its box after the pick closes. Only a staged trash
  // pick registers, so no other card's later move starts here.
  const registers = slot.state === "selected" && slot.card.zone === "TRASH";
  const registerRef = useCallback(
    (node: HTMLButtonElement | null) => {
      if (!registers) return;
      const key = pickCardZoneKey(instanceId);
      if (node) {
        zonePos.register(key, node);
        zonePos.registerCard(instanceId, key);
      } else {
        zonePos.unregister(key);
        zonePos.unregisterCard(instanceId);
      }
    },
    [instanceId, registers, zonePos]
  );
  const { card, state } = slot;
  const faceUp = !slot.faceDown && card.cardId !== "hidden";
  const name = faceUp ? (cardDb[card.cardId]?.name ?? card.cardId) : "Face-down card";
  const ineligible = !orderStep && state === "ineligible";
  const selected = orderStep ? kept : state === "selected";
  const eligible = !orderStep && state === "eligible";
  const reorderable = orderStep && !kept;

  const ariaLabel = [
    name,
    selected ? (orderStep ? "kept" : "selected") : eligible ? "eligible for selection" : null,
    ineligible ? slot.disabledReason : null,
    reorderable ? positionLabel : null,
    reorderable && grabbed ? "picked up" : null,
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <motion.div
      className="relative h-full w-full"
      initial={
        settling ? { y: 0, filter: pickCardFilter.eligible } : false
      }
      animate={{
        // Every pick card sits at one height, eligible or not (Cory,
        // 2026-12-08): the ring and label mark the eligible ones.
        y: 0,
        // A card that cannot be picked darkens rather than turning
        // see-through: the fan sits over the turn bar, whose phase name
        // would otherwise show through it.
        filter: ineligible ? pickCardFilter.ineligible : pickCardFilter.eligible,
        scale: dragging || grabbed ? 1.06 : 1,
      }}
      transition={
        settling ? pickStateTransitionAfter(settleDelay) : pickStateTransition
      }
      onAnimationComplete={() => {
        if (settling) setSettling(false);
      }}
    >
      <button
        ref={registerRef}
        type="button"
        data-testid="hidden-pick-card"
        data-pick-state={orderStep ? (kept ? "kept" : "order") : state}
        data-instance-id={card.instanceId}
        aria-label={ariaLabel}
        aria-pressed={orderStep ? undefined : selected}
        aria-disabled={ineligible || (orderStep && kept) ? true : undefined}
        aria-describedby={ineligible && slot.disabledReason ? descriptionId : undefined}
        onClick={() => {
          if (!orderStep && !ineligible) onToggle();
        }}
        onKeyDown={(event) => {
          if (onKeyDown?.(event)) return;
        }}
        onPointerDown={reorderable ? onPointerDown : undefined}
        className={cn(
          "rounded-card pointer-events-auto relative block h-full w-full border-0 bg-transparent p-0 select-none focus-visible:ring-4 focus-visible:ring-gb-signal-eligible focus-visible:outline-none",
          orderStep ? "touch-none" : "touch-pan-y",
          ineligible && "cursor-default",
          eligible && "cursor-pointer",
          !orderStep && selected && "cursor-pointer",
          reorderable && (dragging ? "cursor-grabbing" : "cursor-grab"),
        )}
      >
        <Card
          variant="modal"
          data={faceUp ? { card, cardId: card.cardId, cardDb } : undefined}
          faceDown={!faceUp}
          sleeveUrl={sleeveUrl}
          interaction={{ tooltipDisabled: !faceUp || dragging }}
          overlays={{
            // Only a selected card wears a ring (Cory, 2026-12-08): the dim
            // on cards that cannot be picked marks the pickable ones. A card
            // picked up by keyboard in the order step keeps its ring.
            highlightRing: selected
              ? "selected"
              : reorderable && grabbed
                ? "eligible"
                : undefined,
          }}
          style={{ width: "100%", height: "100%" }}
        />
        {ineligible && slot.disabledReason && (
          <span id={descriptionId} className="sr-only">
            {slot.disabledReason}
          </span>
        )}
      </button>
      {slot.label &&
        !orderStep &&
        (labelFor === "all" || state === "ineligible") && (
        <motion.span
          aria-hidden="true"
          data-testid="hidden-pick-label"
          className={cn(
            "absolute top-full left-1/2 mt-3 -translate-x-1/2 text-base whitespace-nowrap",
            state === "ineligible" ? "text-gb-text-dim" : "text-gb-text-bright",
          )}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ ...pickLabelIn, delay: labelDelay }}
        >
          {slot.label}
        </motion.span>
      )}
    </motion.div>
  );
}

/* ── Poses ──────────────────────────────────────────────────────── */

/** Poses for a pick row in design px around the fan center. A blind fan
 *  wraps into rows of at most 7 (OPT-1098). */
export function pickFanPoses(
  count: number,
  faceDown: boolean,
): FanSlotPose[] {
  if (count <= 0) return [];
  const rows = Math.ceil(count / HIDDEN_PICK_FAN_MAX);
  const poses: FanSlotPose[] = [];
  const rowH = PICK_FAN_CARD.height + ROW_GAP_PX;
  for (let row = 0; row < rows; row += 1) {
    const inRow = Math.min(HIDDEN_PICK_FAN_MAX, count - row * HIDDEN_PICK_FAN_MAX);
    const rowPoses = fanSlotPoses(inRow, {
      faceDown,
      top: false,
      cardWidth: PICK_FAN_CARD.width,
      maxWidth: PICK_FAN_MAX_W,
    });
    const y = (row - (rows - 1) / 2) * rowH;
    for (const pose of rowPoses) poses.push({ ...pose, y: pose.y + y });
  }
  return poses;
}

/** Distance between neighbouring face-up fan cards, in design px. */
export function pickFanStep(count: number): number {
  const poses = pickFanPoses(count, false);
  return poses.length > 1 ? poses[1].x - poses[0].x : PICK_FAN_CARD.width;
}

/* ── The standalone fan ─────────────────────────────────────────── */

const ZONE_PILE: Record<HiddenZone, string> = {
  deck: "deck",
  trash: "trash",
  life: "life",
  "opponent-hand": "hand",
};

/**
 * OPT-1093: a hidden-zone pick laid out in the board center when no
 * look-at-top-N fan already holds its cards (a trash or Life pick, the
 * opponent's face-down hand, or any pick under reduced motion). The cards
 * come out of their pile and go back to it when the prompt closes.
 */
export function HiddenZonePickFan({
  pick,
  cardDb,
  top,
  sleeveUrl,
  /** Board side ("p" bottom, "o" top) of the zone the cards come from. */
  pilePrefix,
  fromLook = false,
  arrivingIds,
  hidden,
  reducedMotion,
}: {
  pick: HiddenZonePickState;
  cardDb: CardDb;
  /** Board-center y in design px. */
  top: number;
  sleeveUrl?: string | null;
  pilePrefix: "p" | "o";
  /** The cards come from a look's fan at these poses: no entrance of
   *  their own. They fly in through the flight layer (OPT-1128). */
  fromLook?: boolean;
  /** With `fromLook`: cards still flying into their places. Each one shows,
   *  and its label fades in, as its flight lands. */
  arrivingIds?: ReadonlySet<string>;
  hidden: boolean;
  reducedMotion: boolean;
}) {
  const zonePos = useZonePosition();
  const anchorRef = useRef<HTMLDivElement>(null);
  const [entry, setEntry] = useState<{ x: number; y: number } | null>(null);
  const pileKey = `${pilePrefix}-${ZONE_PILE[pick.pick.zones[0] ?? "deck"]}`;
  // Cards shown again after "Look at board" fade in where they rest.
  const [mountedHidden, setMountedHidden] = useState(hidden);
  if (hidden && !mountedHidden) setMountedHidden(true);

  // Measure where the pile sits relative to the fan, so the cards come out
  // of it and go back to it.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const pile = zonePos.getRect(pileKey);
    if (!anchor || !pile) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- layout measurement
      setEntry({ x: 0, y: 0 });
      return;
    }
    const origin = anchor.getBoundingClientRect();
    // The anchor is a fixed 100 design px box: screen px per design px.
    const scale = origin.width / 100 || 1;
     
    setEntry({
      x: (pile.left + pile.width / 2 - (origin.left + origin.width / 2)) / scale,
      y: (pile.top + pile.height / 2 - (origin.top + origin.height / 2)) / scale,
    });
  }, [pileKey, zonePos]);

  const nameOf = useCallback(
    (id: string) => {
      const card = pick.slots.find((slot) => slot.card.instanceId === id)?.card;
      return card ? (cardDb[card.cardId]?.name ?? "Card") : "Card";
    },
    [cardDb, pick.slots]
  );
  const orderStep = pick.step === "order";
  const reorder = useFanReorder({
    enabled: orderStep && !hidden,
    order: pick.order,
    step: pickFanStep(pick.slots.length),
    move: pick.move,
    nameOf,
  });
  const ids = orderStep
    ? [...reorder.order, ...pick.kept]
    : pick.slots.map((slot) => slot.card.instanceId);
  const byId = new Map(pick.slots.map((slot) => [slot.card.instanceId, slot]));
  const faceDown = pick.pick.blind;
  const poses = pickFanPoses(ids.length, faceDown);
  // Out of the pile on first open, `fanMs` apart (OPT-1128). The stagger
  // applies to the entrance only, so later moves (the order step) don't wait.
  const staggered = !fromLook && !reducedMotion && !mountedHidden;
  const [entered, setEntered] = useState(!staggered);
  const entranceMs =
    cardTransitions.handReflow.duration * 1000 +
    Math.max(0, ids.length - 1) * cardStagger.fanMs;
  useLayoutEffect(() => {
    if (entered) return;
    const timer = setTimeout(() => setEntered(true), entranceMs);
    return () => clearTimeout(timer);
  }, [entered, entranceMs]);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-20"
      style={{ top, height: 0 }}
      data-testid="hidden-pick-fan"
      data-pick-layout="fan"
      data-hidden={hidden ? "true" : undefined}
    >
      <div
        ref={anchorRef}
        aria-hidden="true"
        className="invisible absolute left-1/2"
        style={{ width: 100, height: 100, marginLeft: -50, top: -50 }}
      />
      <div aria-live="polite" className="sr-only">
        {reorder.announcement}
      </div>
      <div
        role="group"
        aria-label={orderStep ? "Order the cards" : "Cards to pick from"}
        className="absolute left-1/2 top-0"
      >
        <AnimatePresence>
          {!hidden &&
            entry &&
            ids.map((id, index) => {
              const slot = byId.get(id);
              if (!slot) return null;
              const kept = orderStep && pick.kept.includes(id);
              const pose = poses[index] ?? { x: 0, y: 0, rotate: 0 };
              const dragging = reorder.drag?.id === id;
              const restX = dragging
                ? (poses[pick.order.indexOf(id)]?.x ?? pose.x) + (reorder.drag?.dx ?? 0)
                : pose.x;
              // Out of the pile on first open; a fade when shown again after
              // "Look at board", or with reduced motion.
              const initial =
                mountedHidden || reducedMotion
                  ? { opacity: 0 }
                  : fromLook
                    ? false
                    : { x: entry.x, y: entry.y, opacity: 0, rotate: 0 };
              // A card still flying in from the look's fan stays hidden
              // until its flight lands on this spot.
              const arriving = fromLook && !!arrivingIds?.has(id);
              const entryDelay = entered ? 0 : (index * cardStagger.fanMs) / 1000;
              const landDelay = entered
                ? 0
                : cardTransitions.handReflow.duration + entryDelay;
              const labelDelay =
                landDelay + motionTime(index * PICK_LABEL_STAGGER_MS) / 1000;
              // A card that lands now (out of its pile, or off a look's
              // flight) shows bright first, then settles into its state.
              const lands = !mountedHidden && !reducedMotion && (fromLook || !entered);
              const settleDelay = lands ? landDelay + pickSettleDelay() : 0;
              return (
                <motion.div
                  key={id}
                  className={cn("absolute", arriving && "invisible")}
                  data-arriving={arriving ? "true" : undefined}
                  style={{
                    width: PICK_FAN_CARD.width,
                    height: PICK_FAN_CARD.height,
                    left: -PICK_FAN_CARD.width / 2,
                    top: -PICK_FAN_CARD.height / 2,
                    zIndex: dragging ? 2 : 1,
                  }}
                  initial={initial}
                  animate={{
                    x: restX,
                    y: pose.y - (kept ? KEPT_LIFT_PX : 0),
                    rotate: pose.rotate,
                    opacity: 1,
                  }}
                  exit={{ opacity: 0 }}
                  transition={
                    dragging
                      ? { duration: 0 }
                      : { ...cardTransitions.handReflow, delay: entryDelay }
                  }
                >
                  {!arriving && (
                  <PickFanCard
                    slot={slot}
                    cardDb={cardDb}
                    sleeveUrl={sleeveUrl}
                    orderStep={orderStep}
                    kept={kept}
                    grabbed={reorder.grabbed === id}
                    dragging={dragging}
                    positionLabel={
                      orderStep && !kept
                        ? `Position ${pick.order.indexOf(id) + 1} of ${pick.order.length}`
                        : undefined
                    }
                    onToggle={() => pick.toggle(id)}
                    onKeyDown={(event) => reorder.onKeyDown(id, event)}
                    onPointerDown={(event) => reorder.onPointerDown(id, event)}
                    labelDelay={labelDelay}
                    settleDelay={settleDelay}
                  />
                  )}
                </motion.div>
              );
            })}
        </AnimatePresence>
      </div>
    </div>
  );
}
