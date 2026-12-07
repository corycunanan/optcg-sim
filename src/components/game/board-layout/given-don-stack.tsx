"use client";

import React, { useCallback, useState } from "react";
import { useDndContext, useDraggable } from "@dnd-kit/core";
import { motion, useReducedMotion } from "motion/react";
import type { DonInstance } from "@shared/game-types";
import { cn } from "@/lib/utils";
import { usePressAndHold } from "@/hooks/use-press-and-hold";
import { TooltipContent, TooltipRoot, TooltipTrigger } from "@/components/ui/tooltip";
import type { TargetCardSelectionState } from "@/lib/game/target-selection";
import { givenDonLayout } from "@/lib/game/given-don-layout";
import { Card } from "../card";
import { CARD_TOOLTIP_DELAY_MS } from "../use-card-tooltip";
import { DEFAULT_DON_IMG, type RedistributeDonDrag } from "./constants";

const FILL = { width: "100%", height: "100%" } as const;

/** "1 DON!! given to Nami", "3 DON!! given to Nami". */
export function givenDonLabel(count: number, hostName: string): string {
  return `${count} DON!! given to ${hostName}`;
}

/**
 * DON!! given to a card (Prompt Spec §8, OPT-1084): individual cards tucked
 * under it, perpendicular to it, peeking past its right edge, with an
 * always-visible "×N" count. Hovering, focusing or pressing them shows how
 * many there are. In a DON!! prompt each one is its own click target, with a
 * ring drawn where it already sits: nothing slides out or spreads.
 *
 * Rendered inside the card's slot, centered on the card, beneath it. The
 * caller turns the group with its card (`rotation`).
 */
export const GivenDonStack = React.memo(function GivenDonStack({
  don,
  hostName,
  rotation,
  rotateTransition,
  donArtUrl,
  selectionById,
  onToggle,
  previewCount = 0,
  dragHostId,
  hostId,
  hiddenIds,
}: {
  /** The DON!! shown, in order. */
  don: readonly DonInstance[];
  hostName: string;
  /** Group rotation in degrees (see `givenDonGroupRotation`). */
  rotation: number;
  rotateTransition?: React.ComponentProps<typeof motion.div>["transition"];
  donArtUrl?: string | null;
  /** DON!! prompt state by DON!! id. A DON!! with an entry is a target. */
  selectionById?: ReadonlyMap<string, TargetCardSelectionState>;
  onToggle?: (donInstanceId: string) => void;
  /** The last `previewCount` DON!! are a preview of a move not yet
   * confirmed (OPT-1106), drawn translucent. */
  previewCount?: number;
  /** Set when each DON!! can be dragged onto a recipient (OPT-1107): the
   * card they sit under. */
  dragHostId?: string;
  /** The card the DON!! sit under: DON!! flights find their place by it. */
  hostId?: string;
  /** DON!! still flying in (OPT-1069): their place is kept, empty, so the
   * flight lands exactly there and the card is never seen twice. */
  hiddenIds?: ReadonlySet<string>;
}) {
  const reducedMotion = useReducedMotion();
  // The held DON!! leaves its place: the one under the pointer is the card
  // itself, not a copy beside a stand-in.
  const { active } = useDndContext();
  const heldData = active?.data.current as Partial<RedistributeDonDrag> | undefined;
  const heldDonId = heldData?.type === "redistribute-don" ? heldData.don?.instanceId : undefined;
  const [open, setOpen] = useState(false);
  const openFromHold = useCallback(() => setOpen(true), []);
  const hold = usePressAndHold(openFromHold);
  const count = don.length;
  if (count === 0) return null;

  const layout = givenDonLayout(count);
  const picking = don.some((d) => selectionById?.has(d.instanceId));
  // DON!! still in flight are not counted until they land.
  const landed = count - (hiddenIds?.size ?? 0);
  const label = givenDonLabel(landed, hostName);
  // The count stays upright on screen whatever the group's rotation.
  const countBox = {
    left: layout.peek.left + layout.peek.width / 2,
    top: layout.peek.top + layout.peek.height,
  };

  return (
    <motion.div
      data-given-don-stack=""
      data-given-don-count={landed}
      data-given-don-host={hostId}
      data-given-don-rotation={rotation}
      className="pointer-events-none absolute left-1/2 top-1/2 z-0 size-0"
      initial={false}
      animate={{ rotate: rotation }}
      transition={reducedMotion ? { duration: 0 } : rotateTransition}
    >
      {don.map((d, i) => {
        const box = layout.boxes[i];
        const selection = selectionById?.get(d.instanceId);
        return (
          <div
            key={d.instanceId}
            // The art is decorative: the peek's own label carries the count.
            aria-hidden
            data-given-don-id={d.instanceId}
            data-given-don-index={i}
            data-given-don-preview={i >= count - previewCount ? "" : undefined}
            className={cn(
              // Only a pick dims smoothly: a DON!! landing from a flight
              // shows in the same frame the flight ends (OPT-1069).
              "absolute",
              selection && "transition-opacity duration-150",
              selection?.disabledReason && "opacity-30 saturate-30",
              i >= count - previewCount && "opacity-60",
              (d.instanceId === heldDonId || hiddenIds?.has(d.instanceId)) &&
                "opacity-0",
            )}
            style={{
              left: box.left,
              top: box.top,
              width: box.width,
              height: box.height,
            }}
          >
            {/* The DON!! art is portrait: turn it to lie landscape. */}
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90"
              style={{ width: box.height, height: box.width }}
            >
              <Card
                variant="don"
                state="in-flight"
                artUrl={donArtUrl || DEFAULT_DON_IMG}
                interaction={{ tooltipDisabled: true }}
                style={FILL}
              />
            </div>
          </div>
        );
      })}

      <TooltipRoot
        delayDuration={CARD_TOOLTIP_DELAY_MS}
        open={open}
        onOpenChange={setOpen}
      >
        <TooltipTrigger asChild {...hold}>
          <div
            data-given-don-peek=""
            tabIndex={picking ? -1 : 0}
            aria-label={label}
            className="pointer-events-auto absolute rounded-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gb-signal-eligible"
            style={{
              left: layout.peek.left,
              top: layout.peek.top,
              // At rest the whole peek is one hover target, widened to the
              // minimum target size.
              width: layout.hits[0]?.width ?? layout.peek.width,
              height: layout.peek.height,
            }}
          >
            {picking &&
              don.map((d, i) => {
                const selection = selectionById?.get(d.instanceId);
                if (!selection) return null;
                return (
                  <GivenDonHit
                    key={d.instanceId}
                    don={d}
                    index={i}
                    count={count}
                    box={layout.hits[i]}
                    originTop={layout.peek.top}
                    peekWidth={layout.peek.width}
                    selection={selection}
                    onToggle={onToggle}
                    dragHostId={dragHostId}
                  />
                );
              })}
          </div>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={8} className="z-[250]">
          {label}
        </TooltipContent>
      </TooltipRoot>

      {landed > 0 && (
      <motion.div
        aria-hidden
        data-given-don-count-label=""
        className="pointer-events-none absolute z-10 rounded bg-gb-board-dark/80 px-1 text-base font-semibold leading-none text-gb-text-bright"
        style={{ left: countBox.left, top: countBox.top, x: "-50%", y: "-50%" }}
        initial={false}
        animate={{ rotate: -rotation }}
        transition={reducedMotion ? { duration: 0 } : rotateTransition}
      >
        ×{landed}
      </motion.div>
      )}
    </motion.div>
  );
});

/** One given DON!!'s click target in a DON!! prompt. Its ring sits on the
 *  peeking edge, where the DON!! already is. */
function GivenDonHit({
  don,
  index,
  count,
  box,
  originTop,
  peekWidth,
  selection,
  onToggle,
  dragHostId,
}: {
  don: DonInstance;
  index: number;
  count: number;
  box: { left: number; top: number; width: number; height: number };
  originTop: number;
  peekWidth: number;
  selection: TargetCardSelectionState;
  onToggle?: (donInstanceId: string) => void;
  dragHostId?: string;
}) {
  const disabledReason = selection.disabledReason;
  const toggle = disabledReason ? undefined : () => onToggle?.(don.instanceId);
  // Drag is the second path (Prompt Spec §8): one DON!! onto one recipient,
  // committed on drop. A click still stages it.
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `given-don-${don.instanceId}`,
    data: dragHostId
      ? ({
          type: "redistribute-don",
          don,
          fromCardInstanceId: dragHostId,
        } satisfies RedistributeDonDrag)
      : undefined,
    disabled: !dragHostId,
  });
  return (
    <div
      ref={setNodeRef}
      data-given-don-draggable={dragHostId ? "" : undefined}
      role="button"
      tabIndex={disabledReason ? -1 : 0}
      data-target-selection=""
      data-target-instance-id={don.instanceId}
      aria-label={[
        `Given DON!! ${index + 1} of ${count}`,
        selection.selected
          ? "selected"
          : selection.eligible
            ? "eligible for selection"
            : null,
        disabledReason,
      ]
        .filter(Boolean)
        .join(". ")}
      aria-pressed={selection.selected}
      aria-disabled={disabledReason ? true : undefined}
      onPointerDown={(event) => {
        event.stopPropagation();
        listeners?.onPointerDown?.(event);
      }}
      onClick={(event) => {
        event.stopPropagation();
        toggle?.();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        toggle?.();
      }}
      className={cn(
        "absolute rounded-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gb-signal-eligible",
        dragHostId ? "touch-none cursor-grab" : toggle ? "cursor-pointer" : "cursor-default",
        isDragging && "cursor-grabbing",
      )}
      style={{
        left: 0,
        top: box.top - originTop,
        width: box.width,
        height: box.height,
      }}
    >
      {(selection.selected || selection.eligible) && (
        <span
          aria-hidden
          data-given-don-ring={selection.selected ? "selected" : "eligible"}
          className={cn(
            "pointer-events-none absolute inset-y-0 left-0 rounded-md ring-4",
            selection.selected
              ? "ring-gb-signal-selected"
              : "ring-gb-signal-eligible",
          )}
          style={{ width: peekWidth }}
        />
      )}
    </div>
  );
}
