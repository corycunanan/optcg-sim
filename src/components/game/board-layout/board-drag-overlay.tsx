"use client";

import {
  DragOverlay,
  defaultDropAnimationSideEffects,
  useDndContext,
  type DropAnimation,
} from "@dnd-kit/core";
import { motion, type MotionValue } from "motion/react";
import type { CardDb } from "@shared/game-types";
import { cn } from "@/lib/utils";
import { Card } from "../card";
import { DonCard } from "./don-zone";
import type { DragPayload } from "./constants";

interface BoardDragOverlayProps {
  activeDrag: DragPayload | null;
  /** A dragged Counter card's tag: the power the battle target would have
   *  with it played, from the worker (Prompt Spec §7.3, OPT-1102). */
  counterTag?: string | null;
  cardDb: CardDb;
  donArtUrl?: string | null;
  overlayScale: number;
  tiltX: MotionValue<number>;
  tiltY: MotionValue<number>;
}

/** A cost-area DON!! dropped off any target slides back to its place, and
 * the token stays hidden until it lands so only one DON!! is ever seen
 * (OPT-1107). */
const DON_RETURN: DropAnimation = {
  duration: 200,
  easing: "ease-out",
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0" } },
  }),
};

/** Renders the body-portaled drag preview while preserving board-space scale
 * and the existing card/DON variants for every drag verb. */
export function BoardDragOverlay({
  activeDrag,
  counterTag = null,
  cardDb,
  donArtUrl,
  overlayScale,
  tiltX,
  tiltY,
}: BoardDragOverlayProps) {
  const { over } = useDndContext();
  const returnsHome =
    (activeDrag?.type === "active-don" || activeDrag?.type === "give-don") &&
    over?.data.current?.type !== "don-target";
  return (
    <DragOverlay dropAnimation={returnsHome ? DON_RETURN : null}>
      {activeDrag && (
        <motion.div
          aria-hidden="true"
          style={{
            // The overlay escapes the board transform. Recreate perspective
            // here so velocity tilt reads as depth rather than skew.
            transformPerspective: 1000,
            rotateX: tiltX,
            rotateY: tiltY,
          }}
        >
          <div
            style={{
              transform: `scale(${overlayScale})`,
              transformOrigin: "top left",
            }}
          >
            {activeDrag.type === "hand-card" && (
              <div className="relative">
                <Card
                  variant="hand"
                  data={{ cardDb, card: activeDrag.card }}
                  interaction={{ tooltipDisabled: true }}
                />
                {counterTag && (
                  <span
                    data-testid="counter-drag-tag"
                    className={cn(
                      "bg-gb-surface-info gb-edge-info absolute -top-10 left-1/2 -translate-x-1/2",
                      "rounded px-2 py-1 text-base font-bold whitespace-nowrap tabular-nums",
                      counterTag.startsWith("▼")
                        ? "text-gb-accent-red"
                        : counterTag.startsWith("▲")
                          ? "text-gb-accent-green"
                          : "text-gb-text-bright",
                    )}
                  >
                    {counterTag}
                  </span>
                )}
              </div>
            )}
            {(activeDrag.type === "active-don" ||
              activeDrag.type === "redistribute-don") && (
              <DonCard donArtUrl={donArtUrl} />
            )}
            {activeDrag.type === "give-don" && (
              <DonCard
                donArtUrl={donArtUrl}
                rested={activeDrag.don.state === "RESTED"}
              />
            )}
            {activeDrag.type === "attacker" && (
              <Card
                variant="field"
                data={{ cardDb, card: activeDrag.card }}
                overlays={{ donCount: activeDrag.card.attachedDon.length }}
                interaction={{ tooltipDisabled: true }}
              />
            )}
          </div>
        </motion.div>
      )}
    </DragOverlay>
  );
}
