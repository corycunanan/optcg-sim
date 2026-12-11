"use client";

import React from "react";
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
} from "motion/react";
import type { CardDb, CardInstance } from "@shared/game-types";
import { useZonePosition } from "@/contexts/zone-position-context";
import { flightPose, onNextFrame } from "@/lib/game/card-motion";
import {
  planMulliganMove,
  type FanPose,
  type MulliganFlight,
  type MulliganMovePlan,
} from "@/lib/game/mulligan-motion";
import { cardTravel, mulliganMotion } from "@/lib/motion";
import { Card } from "../card";
import { handSlotZoneKey } from "./board-geometry";
import { PICK_FAN_CARD, pickFanPoses } from "./hidden-zone-pick-fan";
import {
  MULLIGAN_MOVING_STAGES,
  type MulliganStage,
} from "./use-mulligan-fan";

/** The anchor is a fixed 100 design px box: screen px per design px. */
const ANCHOR_PX = 100;

/**
 * The opening hand in the board-center fan (2026-12-11 mulligan redesign).
 * It is the look-at-the-top-5 fan with nothing to pick: no rings, no labels.
 * The cards fly off the viewer's deck pile into the fan, flipping face-up in
 * flight; on Keep they fly into their hand slots, on Mulligan back into the
 * deck, flipping face-down in flight. Each card is one element for its whole
 * time here, so no card is swapped for a stand-in mid-move.
 */
export function MulliganFan({
  cards,
  stage,
  cardDb,
  sleeveUrl,
  top,
  deckZoneKey,
  handZoneKey,
  reducedMotion,
  onMoveDone,
}: {
  cards: readonly CardInstance[];
  stage: MulliganStage;
  cardDb: CardDb;
  sleeveUrl?: string | null;
  /** Board-center y in design px. */
  top: number;
  deckZoneKey: string;
  handZoneKey: string;
  reducedMotion: boolean;
  onMoveDone: (stage: MulliganStage) => void;
}) {
  const zonePos = useZonePosition();
  const anchorRef = React.useRef<HTMLDivElement>(null);
  const [plan, setPlan] = React.useState<{
    stage: MulliganStage;
    move: MulliganMovePlan;
  } | null>(null);
  const cardIds = cards.map((card) => card.instanceId).join("|");

  // Plan each stage's move from where the deck and hand sit right now.
  React.useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const origin = anchor.getBoundingClientRect();
    const scale = origin.width / ANCHOR_PX || 1;
    const centerX = origin.left + origin.width / 2;
    const centerY = origin.top + origin.height / 2;
    const poseOf = (rect: DOMRect | null, fallback: FanPose): FanPose =>
      rect
        ? {
            x: (rect.left + rect.width / 2 - centerX) / scale,
            y: (rect.top + rect.height / 2 - centerY) / scale,
            rotate: 0,
            scale: rect.width / scale / PICK_FAN_CARD.width || 1,
          }
        : fallback;
    const fan: FanPose[] = pickFanPoses(cards.length, false).map((pose) => ({
      x: pose.x,
      y: pose.y,
      rotate: pose.rotate,
      scale: 1,
    }));
    // Without a measured deck the cards rise from below the fan.
    const deck = poseOf(zonePos.getRect(deckZoneKey), {
      x: 0,
      y: PICK_FAN_CARD.height * 2,
      rotate: 0,
      scale: 0.7,
    });
    const decks = cards.map(() => deck);
    let move: MulliganMovePlan;
    switch (stage) {
      case "enter":
      case "deal":
        move = planMulliganMove({
          from: decks,
          to: fan,
          staggerMs: mulliganMotion.fanStaggerMs,
          faceDownFrom: true,
          faceDownTo: false,
          reducedMotion,
        });
        break;
      case "keep":
        move = planMulliganMove({
          from: fan,
          to: cards.map((card, index) =>
            poseOf(
              zonePos.getRect(handSlotZoneKey(handZoneKey, card.instanceId)),
              { ...fan[index], y: fan[index].y + PICK_FAN_CARD.height * 2 }
            )
          ),
          staggerMs: mulliganMotion.toHandStaggerMs,
          faceDownFrom: false,
          faceDownTo: false,
          reducedMotion,
        });
        break;
      case "return":
        move = planMulliganMove({
          from: fan,
          to: decks,
          staggerMs: mulliganMotion.returnStaggerMs,
          faceDownFrom: false,
          faceDownTo: true,
          reducedMotion,
        });
        break;
      default:
        move = planMulliganMove({
          from: fan,
          to: fan,
          staggerMs: 0,
          faceDownFrom: false,
          faceDownTo: false,
          reducedMotion: true,
        });
    }
    setPlan({ stage, move });
    // `cards` is read through `cardIds`: a new array of the same cards
    // must not restart a move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, cardIds, deckZoneKey, handZoneKey, reducedMotion, zonePos]);

  // Tell the stage machine when the move has landed.
  const onMoveDoneRef = React.useRef(onMoveDone);
  React.useEffect(() => {
    onMoveDoneRef.current = onMoveDone;
  }, [onMoveDone]);
  React.useEffect(() => {
    if (!plan || !MULLIGAN_MOVING_STAGES.has(plan.stage)) return;
    const done = plan.stage;
    const id = window.setTimeout(
      () => onMoveDoneRef.current(done),
      plan.move.endsAtMs
    );
    return () => window.clearTimeout(id);
  }, [plan]);

  const atRest = plan?.stage === "fan" || plan?.stage === "hold";
  const current = plan && plan.stage === stage ? plan : null;

  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-20"
      style={{ top, height: 0 }}
      data-testid="mulligan-fan"
      data-stage={stage}
    >
      <div
        ref={anchorRef}
        aria-hidden="true"
        className="invisible absolute left-1/2"
        style={{
          width: ANCHOR_PX,
          height: ANCHOR_PX,
          marginLeft: -ANCHOR_PX / 2,
          top: -ANCHOR_PX / 2,
        }}
      />
      <div
        role="list"
        aria-label="Opening hand"
        className="absolute top-0 left-1/2"
      >
        {current &&
          cards.map((card, index) => {
            const flight = current.move.flights[index];
            if (!flight) return null;
            return (
              <MulliganFanCard
                key={card.instanceId}
                card={card}
                cardDb={cardDb}
                sleeveUrl={sleeveUrl}
                flight={flight}
                atRest={atRest}
                reducedMotion={reducedMotion}
                // The first card leaves first and stays over the rest.
                zIndex={stage === "return" ? 20 - index : 10 + index}
              />
            );
          })}
      </div>
    </div>
  );
}

function MulliganFanCard({
  card,
  cardDb,
  sleeveUrl,
  flight,
  atRest,
  reducedMotion,
  zIndex,
}: {
  card: CardInstance;
  cardDb: CardDb;
  sleeveUrl?: string | null;
  flight: MulliganFlight;
  atRest: boolean;
  reducedMotion: boolean;
  zIndex: number;
}) {
  const progress = useMotionValue(0);
  const pose = (p: number) => {
    const travel = flightPose(
      p,
      flight.from,
      flight.to,
      { from: flight.from.rotate, to: flight.to.rotate },
      reducedMotion
    );
    const base = flight.from.scale + (flight.to.scale - flight.from.scale) * p;
    return { ...travel, scale: travel.scale * base };
  };
  const x = useTransform(progress, (p) => pose(p).x);
  const y = useTransform(progress, (p) => pose(p).y);
  const rotate = useTransform(progress, (p) => pose(p).rotate);
  const scale = useTransform(progress, (p) => pose(p).scale);

  // The side shown now. A card that turns over shows its old side until it
  // departs, then `CardFaces` plays the shared flip during the flight.
  const [faceDown, setFaceDown] = React.useState(
    flight.flipAtMs === null ? flight.faceDown : !flight.faceDown
  );

  React.useEffect(() => {
    progress.set(0);
    let controls: { stop: () => void } | null = null;
    let flipTimer: number | null = null;
    const cancelStart = onNextFrame(() => {
      if (flight.flipAtMs !== null) {
        flipTimer = window.setTimeout(
          () => setFaceDown(flight.faceDown),
          flight.flipAtMs
        );
      }
      if (flight.durationMs <= 0) {
        progress.set(1);
        return;
      }
      controls = animate(progress, 1, {
        duration: flight.durationMs / 1000,
        delay: flight.departAtMs / 1000,
        ease: cardTravel.ease,
      });
    });
    return () => {
      cancelStart();
      controls?.stop();
      if (flipTimer !== null) window.clearTimeout(flipTimer);
    };
  }, [flight, progress]);

  const name = cardDb[card.cardId]?.name ?? card.cardId;
  return (
    <motion.div
      role="listitem"
      aria-label={name}
      tabIndex={atRest ? 0 : -1}
      data-testid="mulligan-fan-card"
      data-instance-id={card.instanceId}
      className="rounded-card focus-visible:ring-gb-signal-eligible pointer-events-auto absolute focus-visible:ring-4 focus-visible:outline-none"
      style={{
        width: PICK_FAN_CARD.width,
        height: PICK_FAN_CARD.height,
        left: -PICK_FAN_CARD.width / 2,
        top: -PICK_FAN_CARD.height / 2,
        x,
        y,
        rotate,
        scale,
        zIndex,
      }}
    >
      <Card
        variant="modal"
        state={atRest ? undefined : "in-flight"}
        data={{ card, cardId: card.cardId, cardDb }}
        faceDown={faceDown}
        sleeveUrl={sleeveUrl}
        interaction={{ tooltipDisabled: !atRest || faceDown }}
        style={{ width: "100%", height: "100%" }}
      />
    </motion.div>
  );
}
