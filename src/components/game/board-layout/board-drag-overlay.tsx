"use client";

import {
  DragOverlay,
  defaultDropAnimationSideEffects,
  useDndContext,
  type DropAnimation,
} from "@dnd-kit/core";
import { motion, type MotionValue } from "motion/react";
import { motionTime } from "@/lib/animation-speed";
import {
  ATTACKER_SETTLE_EASE,
  ATTACKER_SETTLE_MS,
  useAttackerDragPose,
} from "@/hooks/use-attacker-drag-pose";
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

/** A held attacker dropped anywhere slides back into its zone (OPT-1173):
 *  back to scale 1 and upright, while the card left in the zone stays at
 *  .3. On a valid drop the arrow stays locked on the target. */
function attackerSettle(): DropAnimation {
  return {
    duration: motionTime(ATTACKER_SETTLE_MS),
    easing: `cubic-bezier(${ATTACKER_SETTLE_EASE.join(",")})`,
    // Land centered in the zone's square slot, at the card's own size (the
    // default keyframes would stretch the card to the slot).
    keyframes: ({ transform, active, dragOverlay }) => {
      const x = transform.final.x + (active.rect.width - dragOverlay.rect.width) / 2;
      const y = transform.final.y + (active.rect.height - dragOverlay.rect.height) / 2;
      return [
        { transform: `translate3d(${transform.initial.x}px, ${transform.initial.y}px, 0)` },
        { transform: `translate3d(${x}px, ${y}px, 0)` },
      ];
    },
    sideEffects: defaultDropAnimationSideEffects({
      styles: { active: { opacity: "0.3" } },
    }),
  };
}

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
  const attackerPose = useAttackerDragPose(activeDrag?.type === "attacker");
  return (
    <DragOverlay
      dropAnimation={
        returnsHome
          ? DON_RETURN
          : activeDrag?.type === "attacker" && !attackerPose.reducedMotion
            ? attackerSettle()
            : null
      }
    >
      {activeDrag && (
        <motion.div
          aria-hidden="true"
          style={{
            // The overlay escapes the board transform. Recreate perspective
            // here so velocity tilt reads as depth rather than skew.
            transformPerspective: 1000,
            rotateX: activeDrag.type === "attacker" ? 0 : tiltX,
            rotateY: activeDrag.type === "attacker" ? 0 : tiltY,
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
              // OPT-1173: the held attacker lifts, casts a deep shadow and
              // leans into its sideways motion (a flat turn, not the 3D
              // tilt of other drags).
              <motion.div
                data-testid="attacker-drag-ghost"
                className="shadow-gb-fx-drag rounded-md"
                style={{ scale: attackerPose.scale, rotate: attackerPose.rotate }}
              >
                <Card
                  variant="field"
                  data={{ cardDb, card: activeDrag.card }}
                  overlays={{ donCount: activeDrag.card.attachedDon.length }}
                  interaction={{ tooltipDisabled: true }}
                />
              </motion.div>
            )}
          </div>
        </motion.div>
      )}
    </DragOverlay>
  );
}
