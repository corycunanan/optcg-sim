"use client";

import React from "react";
import { createPortal } from "react-dom";
import {
  animate,
  motion,
  motionValue,
  AnimatePresence,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import type { CardDb } from "@shared/game-types";
import type { CardTransition } from "@/hooks/use-card-transitions";
import { useZonePosition } from "@/contexts/zone-position-context";
import {
  flipSeconds,
  flightDurationMs,
  flightPose,
  onNextFrame,
  planFlight,
} from "@/lib/game/card-motion";
import {
  cardBattleKO,
  cardFizzle,
  cardFizzleReduced,
  cardTransitions,
  cardTravel,
  counterReveal,
  donReturnFlight,
} from "@/lib/motion";
import { getPortalContainer } from "../scaled-board";
import { Card } from "../card";
import { CARD_SIZES } from "../card/sizes";
import {
  BOARD_CARD_W,
  BOARD_CARD_H,
  HAND_CARD_W,
  HAND_CARD_H,
  DEFAULT_DON_IMG,
} from "./constants";
import { donSlotZoneKey, handSlotZoneKey, lifeZoneRotate } from "./board-geometry";
import { isLookSlotZoneKey } from "@/lib/game/deck-look";
import { GIVEN_DON_H, GIVEN_DON_W } from "@/lib/game/given-don-layout";

const DON_TOKEN_W = 50;
const DON_TOKEN_H = 70;
const FILL_TRANSITION_FRAME = { width: "100%", height: "100%" } as const;

interface CardAnimationLayerProps {
  transitions: CardTransition[];
  cardDb: CardDb;
  onComplete: (id: string) => void;
  sleeveUrls?: [string | null, string | null];
  donArtUrls?: [string | null, string | null];
  /** Each player's chosen DON!! back; null keeps the default DON!! back. */
  donBackUrls?: [string | null, string | null];
  /** The board's CSS zoom. Ghosts render outside the zoomed board (in the
   *  portal), so board-card sizes are scaled to match the cards they leave
   *  and land on. Defaults to 1. */
  boardScale?: number;
  /** Field cards shown rested. A DON!! token hides under the card's real
   *  footprint, which turns sideways when the card is rested (OPT-1058). */
  restedInstanceIds?: ReadonlySet<string>;
  /** Field cards shown standing. With `restedInstanceIds` the layer keeps
   *  each field card's last shown state after it leaves, so a K.O.'d
   *  defender fades out turned and dimmed the way it stood (OPT-1174). */
  activeInstanceIds?: ReadonlySet<string>;
  /** A card leaves a look fan slot (OPT-1056). Keep it stable: the layer
   *  is memoized. */
  onLookDeparture?: (zoneKey: string) => void;
}

/** A rested field card's turn and dimming (the Card "rest" preset). */
const RESTED_ROTATE = 90;
const RESTED_BRIGHTNESS = 0.6;

/** The battle K.O. filter keyframes, starting from a card's own brightness:
 *  the flare is relative, so a dimmed rested card brightens as much. */
function battleKoFilterFrom(base: number): string[] {
  const flare = 1.8;
  return [
    `brightness(${base}) blur(0px)`,
    `brightness(${Math.round(base * flare * 100) / 100}) blur(3px)`,
  ];
}

interface GhostBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Usable when the registered element was measured while laid out. */
function measured(rect: DOMRect | null): rect is DOMRect {
  return !!rect && rect.width > 0 && rect.height > 0;
}

/** A field card's visible footprint inside its square slot: a portrait
 *  board card, turned sideways when the card is rested. */
export function cardFootprint(
  slot: { left: number; top: number; width: number; height: number },
  rested: boolean,
  boardScale: number
): GhostBox {
  const w = (rested ? BOARD_CARD_H : BOARD_CARD_W) * boardScale;
  const h = (rested ? BOARD_CARD_W : BOARD_CARD_H) * boardScale;
  return {
    x: slot.left + (slot.width - w) / 2,
    y: slot.top + (slot.height - h) / 2,
    w,
    h,
  };
}

/** A `w`×`h` box centred in `rect`. */
function centeredBox(rect: DOMRect, w: number, h: number): GhostBox {
  return {
    x: rect.left + (rect.width - w) / 2,
    y: rect.top + (rect.height - h) / 2,
    w,
    h,
  };
}

/** `clip-path` for a full-viewport layer that cuts out `hole`, so what the
 *  layer draws passes beneath that box (OPT-1058). */
export function clipOutside(hole: GhostBox): string {
  const r = (n: number) => Math.round(n * 100) / 100;
  // A frame far larger than any viewport, with the hole wound inside it.
  const outer = "M-10000 -10000H20000V20000H-10000Z";
  const inner =
    `M${r(hole.x)} ${r(hole.y)}h${r(hole.w)}v${r(hole.h)}h${r(-hole.w)}Z`;
  return `path(evenodd, "${outer} ${inner}")`;
}

/** The enlarged box a Counter lands in over its trash (OPT-1103), kept on
 *  screen: it grows from the pile's center and is nudged inside the
 *  viewport when the pile sits near an edge. */
export function revealOverPile(
  pile: GhostBox,
  landScale: number,
  viewport: { width: number; height: number } | null =
    typeof window === "undefined"
      ? null
      : { width: window.innerWidth, height: window.innerHeight },
): GhostBox {
  const w = pile.w * landScale;
  const h = pile.h * landScale;
  let x = pile.x + (pile.w - w) / 2;
  let y = pile.y + (pile.h - h) / 2;
  if (viewport) {
    const margin = 8;
    x = Math.min(Math.max(margin, x), viewport.width - w - margin);
    y = Math.min(Math.max(margin, y), viewport.height - h - margin);
  }
  return { x, y, w, h };
}

/** Reduced motion (OPT-1103): the Counter appears on its trash enlarged,
 *  holds, then settles to pile size, with no flight. */
function RevealInPlace({
  transition,
  pile,
  cardDb,
  onComplete,
}: {
  transition: CardTransition;
  pile: GhostBox;
  cardDb: CardDb;
  onComplete: () => void;
}) {
  const big = revealOverPile(pile, counterReveal.landScale);
  const hold = (transition.delay ?? 0) + counterReveal.holdMs / 1000;
  return (
    <motion.div
      data-flight-id={transition.id}
      data-counter-reveal=""
      initial={{ x: big.x, y: big.y, width: big.w, height: big.h, opacity: 0 }}
      animate={{
        x: [big.x, big.x, pile.x],
        y: [big.y, big.y, pile.y],
        width: [big.w, big.w, pile.w],
        height: [big.h, big.h, pile.h],
        opacity: 1,
      }}
      transition={{
        opacity: { duration: 0, delay: transition.delay ?? 0 },
        default: {
          duration: hold + counterReveal.settleMs / 1000,
          times: [0, hold / (hold + counterReveal.settleMs / 1000), 1],
          ease: "linear",
        },
      }}
      exit={{ opacity: 0 }}
      onAnimationComplete={onComplete}
      style={{ position: "fixed", left: 0, top: 0, pointerEvents: "none" }}
    >
      <Card
        variant="field"
        state="in-flight"
        data={
          transition.cardId && transition.cardId !== "hidden"
            ? { cardId: transition.cardId, cardDb }
            : undefined
        }
        interaction={{ tooltipDisabled: true }}
        style={FILL_TRANSITION_FRAME}
      />
    </motion.div>
  );
}

/** Draws its children beneath a field card: everything inside `rect` is
 *  clipped away, so a DON!! token slides under the card's edge. */
function BeneathCard({
  rect,
  children,
}: {
  rect: GhostBox;
  children: React.ReactNode;
}) {
  return (
    <div
      className="pointer-events-none fixed inset-0"
      style={{ clipPath: clipOutside(rect) }}
    >
      {children}
    </div>
  );
}

/**
 * A given DON!!'s own place under its card, as a flight box: the portrait
 * DON!! card centered on that place, and the turn that lays it the way the
 * stack draws it (OPT-1069). `fromEnd` counts from the last DON!! (1 = last).
 * Read live, so a stack that re-centers as it grows pulls the flight along.
 */
export function givenDonPlace(
  hostId: string | undefined,
  fromEnd: number,
  boardScale: number,
): { box: GhostBox; rotate: number } | null {
  if (!hostId || typeof document === "undefined") return null;
  const stack = document.querySelector(
    `[data-given-don-host="${CSS.escape(hostId)}"]`,
  );
  if (!stack) return null;
  const places = Array.from(
    stack.querySelectorAll<HTMLElement>(
      "[data-given-don-index]:not([data-given-don-preview])",
    ),
  );
  const place = places[places.length - fromEnd];
  if (!place) return null;
  const rect = place.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  // The art lies a quarter turn from its group, which turns with the card.
  const turn = (Number(stack.getAttribute("data-given-don-rotation")) || 0) + 90;
  const rotate = ((turn % 360) + 360) % 360;
  const w = GIVEN_DON_H * boardScale;
  const h = GIVEN_DON_W * boardScale;
  return {
    box: {
      x: rect.left + rect.width / 2 - w / 2,
      y: rect.top + rect.height / 2 - h / 2,
      w,
      h,
    },
    rotate: rotate > 180 ? rotate - 360 : rotate,
  };
}

/**
 * A travelling card (OPT-1054): flips where it stands when its destination
 * needs the other side, then flies a shallow arc to its destination. The
 * pose is a pure function of eased progress (`flightPose`), and the
 * destination is re-read every frame, so a landing slot that is still
 * reflowing (a hand opening space for the drawn cards) pulls the card along
 * with it: the card lands exactly where its placeholder is, with no jump.
 */
function TravelGhost({
  transition,
  from,
  resolveTarget,
  variant,
  cardDb,
  sleeveUrl,
  onComplete,
  boardScale,
  profile,
  content,
  endRotate: endRotateOverride,
  lean = true,
  fromRotate = 0,
  dipPx = 0,
  settleTo,
  instantExit = false,
}: {
  transition: CardTransition;
  from: GhostBox;
  resolveTarget: () => GhostBox;
  variant: "hand" | "field" | "modal";
  cardDb: CardDb;
  sleeveUrl?: string | null;
  onComplete: () => void;
  /** Viewport px per design px: distance, duration and arc use design px. */
  boardScale: number;
  /** A fixed duration and lower arc cap (DON!! tokens). */
  profile?: {
    durationMs: number;
    arcMaxPx: number;
    /** Overrides the flight ease (give DON!!, OPT-1132). */
    ease?: readonly [number, number, number, number];
  };
  /** Replaces the travelling card (a DON!! token). */
  content?: React.ReactNode;
  /** Landing rotation; defaults to the played card's orientation. */
  endRotate?: number;
  /** Lean toward the travel direction (off for a token turning rested). */
  lean?: boolean;
  /** The card's tilt where it starts, in degrees (a look fan card). */
  fromRotate?: number;
  /** Dip this many viewport px down (negative: up) while it flips, before
   *  it leaves (an opponent's Counter, OPT-1103). */
  dipPx?: number;
  /** After landing, hold, then shrink onto this box before completing
   *  (a Counter reveal on the trash, OPT-1103). */
  settleTo?: () => GhostBox;
  /** Leave in the frame the resting card appears, with no fade: a DON!!
   *  hands off to the DON!! already drawn in its place (OPT-1069). */
  instantExit?: boolean;
}) {
  const plan = planFlight(transition);
  const endRotate = endRotateOverride ?? (transition.playedRested ? 90 : 0);
  const x = useMotionValue(from.x);
  const y = useMotionValue(from.y);
  const width = useMotionValue(from.w);
  const height = useMotionValue(from.h);
  const rotate = useMotionValue(fromRotate);
  const scale = useMotionValue(1);
  // A card leaving the look fan stays invisible until its own start, while
  // its fan slot still shows it (OPT-1056).
  const hiddenUntil =
    transition.hiddenUntilDelay && (transition.delay ?? 0) > 0
      ? (transition.delay ?? 0)
      : 0;

  // A revealed pick turns face-down as it lands in the hand (OPT-1056).
  const [landed, setLanded] = React.useState(false);
  const resolveTargetRef = React.useRef(resolveTarget);
  const onCompleteRef = React.useRef(onComplete);
  const settleToRef = React.useRef(settleTo);
  React.useEffect(() => {
    resolveTargetRef.current = resolveTarget;
    onCompleteRef.current = onComplete;
    settleToRef.current = settleTo;
  });

  React.useEffect(() => {
    const first = resolveTargetRef.current();
    const pxPerDesign = boardScale > 0 ? boardScale : 1;
    // The flight leaves from where the dip ends.
    const start: GhostBox = dipPx ? { ...from, y: from.y + dipPx } : from;
    // The ghost layer sits outside the zoomed board: convert to design px.
    const distance =
      Math.hypot(first.x - start.x, first.y - start.y) / pxPerDesign;
    const geometry = { scale: pxPerDesign, arcMaxPx: profile?.arcMaxPx, lean };
    const progress = motionValue(0);
    const apply = (p: number) => {
      const target = resolveTargetRef.current();
      const pose = flightPose(
        p,
        start,
        target,
        { from: fromRotate, to: endRotate },
        false,
        geometry
      );
      x.set(pose.x);
      y.set(pose.y);
      width.set(start.w + (target.w - start.w) * p);
      height.set(start.h + (target.h - start.h) * p);
      rotate.set(pose.rotate);
      scale.set(pose.scale);
    };
    // Start the clock on the first frame after mount (as `CardFaces` does
    // for the flip), so a long commit cannot swallow the start of the move.
    let controls: { stop: () => void } | null = null;
    let dipControls: { stop: () => void } | null = null;
    let settleControls: Array<{ stop: () => void }> = [];
    let cancelFollow = () => {};
    let landTimer: ReturnType<typeof setTimeout> | undefined;
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    // Land, hold, then shrink onto the pile (OPT-1103).
    const settle = (box: GhostBox) => {
      holdTimer = setTimeout(() => {
        const t = {
          duration: counterReveal.settleMs / 1000,
          ease: cardTravel.ease,
        };
        settleControls = [
          animate(x, box.x, t),
          animate(y, box.y, t),
          animate(width, box.w, t),
          animate(height, box.h, t),
          animate(scale, 1, t),
          animate(rotate, endRotate, {
            ...t,
            onComplete: () => onCompleteRef.current(),
          }),
        ];
      }, counterReveal.holdMs);
    };
    // After landing the ghost fades out over the card; it keeps following
    // the live slot so a hand still settling from its re-fan stays flush.
    const follow = () => {
      apply(1);
      cancelFollow = onNextFrame(follow);
    };
    const cancelStart = onNextFrame(() => {
      const durationMs = profile?.durationMs ?? flightDurationMs(distance);
      if (transition.landFaceDown) {
        // Turn over as it settles into the hand: the flip ends on landing,
        // so the card is never seen face-up on top of the board's chrome.
        landTimer = setTimeout(
          () => setLanded(true),
          Math.max(0, plan.departAt * 1000 + durationMs - flipSeconds() * 1000),
        );
      }
      if (dipPx) {
        dipControls = animate(y, start.y, {
          duration: counterReveal.dipMs / 1000,
          ease: cardTravel.ease,
          delay: plan.flipAt ?? plan.departAt,
        });
      }
      controls = animate(progress, 1, {
        duration: durationMs / 1000,
        ease: profile?.ease ? [...profile.ease] : cardTravel.ease,
        delay: plan.departAt,
        onUpdate: apply,
        onComplete: () => {
          apply(1);
          const settleBox = settleToRef.current?.();
          if (settleBox) {
            settle(settleBox);
            return;
          }
          onCompleteRef.current();
          // Without a frame clock (tests) there is nothing to follow.
          if (typeof requestAnimationFrame === "function") {
            cancelFollow = onNextFrame(follow);
          }
        },
      });
    });
    return () => {
      cancelStart();
      controls?.stop();
      dipControls?.stop();
      settleControls.forEach((control) => control.stop());
      cancelFollow();
      clearTimeout(landTimer);
      clearTimeout(holdTimer);
    };
    // The flight is planned once, at mount; later renders only refresh the
    // target resolver through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <motion.div
      data-flight-id={transition.id}
      data-counter-reveal={transition.counterReveal ? "" : undefined}
      initial={hiddenUntil > 0 ? { opacity: 0 } : false}
      animate={{
        opacity: 1,
        transition: { duration: 0, delay: hiddenUntil },
      }}
      exit={
        instantExit ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }
      }
      transition={cardTransitions.zoneExit}
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        x,
        y,
        width,
        height,
        rotate,
        scale,
        pointerEvents: "none",
        // A card dealt from under a flipping pile top stays beneath it.
        zIndex: transition.flip === "under" ? 0 : 1,
      }}
    >
      {content ?? (
        <Card
          variant={variant}
          size={transition.spotlightSourceSize}
          state="in-flight"
          data={
            transition.cardId && transition.cardId !== "hidden"
              ? { cardId: transition.cardId, cardDb }
              : undefined
          }
          faceDown={plan.faceDown || landed}
          flipFrom={
            plan.flipAt === null
              ? undefined
              : {
                  faceDown: plan.initialFaceDown,
                  delay: plan.flipAt,
                  instant: plan.flipInstant,
                }
          }
          sleeveUrl={sleeveUrl}
          interaction={{ tooltipDisabled: true }}
          style={FILL_TRANSITION_FRAME}
        />
      )}
    </motion.div>
  );
}

interface FlyingCardProps {
  transition: CardTransition;
  cardDb: CardDb;
  onComplete: () => void;
  sleeveUrl?: string | null;
  donArtUrl?: string | null;
  donBackUrl?: string | null;
  reducedMotion: boolean;
  boardScale: number;
  restedInstanceIds?: ReadonlySet<string>;
  /** Field cards last shown rested, kept after they leave the board. */
  lastRestedIds?: ReadonlySet<string>;
  /** A card leaves a look fan slot (OPT-1056): the slot hides it. */
  onLookDeparture?: (zoneKey: string) => void;
}

/**
 * A card leaving a look fan (OPT-1056) mounts only when its own start
 * comes: the fan may close up or turn its cards over before then, so the
 * flight measures its slot (and takes over from it) at that moment.
 */
function FlyingCard(props: FlyingCardProps) {
  const { transition } = props;
  const delay = transition.delay ?? 0;
  const deferred =
    isLookSlotZoneKey(transition.fromZoneKey) &&
    !!transition.hiddenUntilDelay &&
    delay > 0;
  const [started, setStarted] = React.useState(!deferred);
  React.useEffect(() => {
    if (started) return;
    const wait = transition.startedAt + delay * 1000 - Date.now();
    const timer = setTimeout(() => setStarted(true), Math.max(0, wait));
    return () => clearTimeout(timer);
  }, [started, transition.startedAt, delay]);
  const live = React.useMemo(
    () =>
      deferred
        ? { ...transition, delay: 0, hiddenUntilDelay: false }
        : transition,
    [deferred, transition],
  );
  if (!started) return null;
  return <FlyingCardNow {...props} transition={live} />;
}

/** The tilt a look fan slot shows its card at, read from the slot. */
function lookSlotRotate(zoneKey: string): number {
  if (typeof document === "undefined") return 0;
  const slot = document.querySelector(
    `[data-look-slot="${CSS.escape(zoneKey)}"]`,
  );
  return Number(slot?.getAttribute("data-look-rotate") ?? 0) || 0;
}

function FlyingCardNow({
  transition,
  cardDb,
  onComplete,
  sleeveUrl,
  donArtUrl,
  donBackUrl,
  reducedMotion,
  boardScale,
  restedInstanceIds,
  lastRestedIds,
  onLookDeparture,
}: FlyingCardProps) {
  const zonePos = useZonePosition();
  const isTransform = transition.kind === "transform";
  const isDonReturn = transition.kind === "don-return";
  // A DON!! given to a card, or returning from under one, passes beneath it.
  const isDonUnder = transition.kind === "don-attach" || isDonReturn;
  const isFromHand = transition.fromZoneKey.endsWith("-hand");
  const isHandBound = transition.toZoneKey.endsWith("-hand");
  // Look fan slots (OPT-1056) are larger than board cards: flights into and
  // out of them take the slot's own footprint.
  const isFromLook = isLookSlotZoneKey(transition.fromZoneKey);
  const isLookBound = isLookSlotZoneKey(transition.toZoneKey);
  // A battle K.O.'d defender (OPT-1174) fades where it stood: turned and
  // dimmed when it was rested, as the board showed it.
  const [battleKoRested] = React.useState(
    () =>
      !!transition.battleKo &&
      !!transition.fxInstanceId &&
      !!lastRestedIds?.has(transition.fxInstanceId),
  );
  const [fromRotate] = React.useState(() =>
    battleKoRested
      ? RESTED_ROTATE
      : isFromLook
        ? lookSlotRotate(transition.fromZoneKey)
        : lifeZoneRotate(transition.fromZoneKey),
  );
  // A given DON!! lands in, and a returning one leaves, its own place in its
  // card's given stack, turned the way the stack draws it (OPT-1069).
  const [donPlace] = React.useState(() =>
    isDonUnder
      ? givenDonPlace(
          transition.targetInstanceId,
          transition.donStackFromEnd ?? 1,
          boardScale,
        )
      : null,
  );
  // A card landing in Life turns sideways on the way (OPT-1085).
  const lifeLandingRotate = lifeZoneRotate(transition.toZoneKey);
  // The flight takes over from the fan slot in the same frame it appears.
  React.useLayoutEffect(() => {
    if (isFromLook) onLookDeparture?.(transition.fromZoneKey);
  }, [isFromLook, onLookDeparture, transition.fromZoneKey]);
  // A hand card's own slot is registered by `HandLayer`; a card that just
  // left the hand keeps its last measured slot. Prefer it over the hand
  // container so the card departs from (and lands in) its real place.
  const fromSlotRect =
    isFromHand && transition.instanceId
      ? zonePos.getRect(
          handSlotZoneKey(transition.fromZoneKey, transition.instanceId)
        )
      : null;
  // A DON!! leaving the cost area departs from its own token's slot, which
  // the registry remembers after the token unmounts (OPT-1057).
  const isDonMove = transition.kind === "don-move";
  const fromDonSlotRect =
    isDonMove && transition.donInstanceId
      ? zonePos.getRect(
          donSlotZoneKey(transition.fromZoneKey, transition.donInstanceId)
        )
      : null;
  const fromRect = measured(fromSlotRect)
    ? fromSlotRect
    : measured(fromDonSlotRect)
      ? fromDonSlotRect
      : zonePos.getRect(transition.fromZoneKey);
  const toRect = zonePos.getRect(transition.toZoneKey);
  const isCounterReveal = !!transition.counterReveal;
  // Reduced motion keeps a Counter's reveal on the trash, without a flight.
  const revealInPlace = isCounterReveal && reducedMotion && measured(toRect);
  const canAnimate =
    revealInPlace ||
    Boolean(
      fromRect && (isTransform || toRect) && (!reducedMotion || isTransform)
    );

  // If we can't resolve both positions, clean up immediately
  React.useEffect(() => {
    if (!canAnimate) onComplete();
  }, [canAnimate, onComplete]);

  if (revealInPlace && toRect) {
    const pile = centeredBox(toRect, BOARD_CARD_W * boardScale, BOARD_CARD_H * boardScale);
    return (
      <RevealInPlace
        transition={transition}
        pile={pile}
        cardDb={cardDb}
        onComplete={onComplete}
      />
    );
  }

  if (!canAnimate || !fromRect) return null;

  const isFromSpotlight = transition.spotlightSourceSize !== undefined;
  const destinationRect = toRect ?? fromRect;

  if (isDonUnder) {
    // A given DON!! flies straight into its own place in the card's given
    // stack, where the stack keeps an empty slot for it, and the flight
    // hands off to it in the frame it lands: one DON!! the whole way, with
    // no sink, no fade and no stand-in (Prompt Spec §8, OPT-1069). It is
    // clipped out wherever it overlaps the card, so it passes beneath it
    // (OPT-1058). A Refresh return leaves from its place the same way, to
    // its own slot in the cost area, and lands rested.
    const cardRect = isDonReturn ? fromRect : destinationRect;
    const cardRested =
      !!transition.targetInstanceId &&
      !!restedInstanceIds?.has(transition.targetInstanceId);
    const tokenW = DON_TOKEN_W * boardScale;
    const tokenH = DON_TOKEN_H * boardScale;
    const centered = (rect: DOMRect): GhostBox => ({
      x: rect.left + (rect.width - tokenW) / 2,
      y: rect.top + (rect.height - tokenH) / 2,
      w: tokenW,
      h: tokenH,
    });
    const placeFromEnd = transition.donStackFromEnd ?? 1;
    const resolveTarget = isDonReturn
      ? () => {
          // The returning DON!! renders hidden in its cost-area slot until
          // it lands; aim at that slot (read live, as the area re-fans).
          const slot = transition.instanceId
            ? zonePos.getRect(
                donSlotZoneKey(transition.toZoneKey, transition.instanceId)
              )
            : null;
          return measured(slot) ? centered(slot) : centered(destinationRect);
        }
      : () =>
          givenDonPlace(transition.targetInstanceId, placeFromEnd, boardScale)
            ?.box ?? centered(destinationRect);
    return (
      <BeneathCard
        rect={cardFootprint(cardRect, cardRested, boardScale)}
      >
        <TravelGhost
          transition={transition}
          from={isDonReturn && donPlace ? donPlace.box : centered(fromRect)}
          resolveTarget={resolveTarget}
          variant="field"
          cardDb={cardDb}
          onComplete={onComplete}
          boardScale={boardScale}
          profile={isDonReturn ? donReturnFlight : cardTransitions.donGive}
          fromRotate={isDonReturn ? (donPlace?.rotate ?? 0) : 0}
          endRotate={isDonReturn ? 90 : (donPlace?.rotate ?? 0)}
          lean={!isDonReturn && !donPlace}
          instantExit
          content={
            <Card
              variant="don"
              state="in-flight"
              artUrl={donArtUrl || DEFAULT_DON_IMG}
              style={FILL_TRANSITION_FRAME}
            />
          }
        />
      </BeneathCard>
    );
  }

  if (isDonMove) {
    // DON!! deck <-> field (OPT-1057): the token turns over where it stands
    // when its destination needs the other side (the top of the DON!! deck
    // flips; the ones under it come off already face-up), then flies the
    // DON!! arc. A placed DON!! aims at its own cost-area slot, read live so
    // it lands flush while the row re-fans.
    const plan = planFlight(transition);
    const donInstanceId = transition.donInstanceId;
    const tokenW = DON_TOKEN_W * boardScale;
    const tokenH = DON_TOKEN_H * boardScale;
    const resolveTarget = (): GhostBox => {
      if (donInstanceId) {
        const slot = zonePos.getRect(
          donSlotZoneKey(transition.toZoneKey, donInstanceId)
        );
        if (measured(slot)) {
          return {
            x: slot.left + (slot.width - tokenW) / 2,
            y: slot.top + (slot.height - tokenH) / 2,
            w: tokenW,
            h: tokenH,
          };
        }
      }
      return centeredBox(destinationRect, tokenW, tokenH);
    };
    return (
      <TravelGhost
        transition={transition}
        from={centeredBox(fromRect, tokenW, tokenH)}
        resolveTarget={resolveTarget}
        variant="field"
        cardDb={cardDb}
        onComplete={onComplete}
        boardScale={boardScale}
        profile={cardTransitions.donAttach}
        instantExit
        content={
          <Card
            variant="don"
            state="in-flight"
            artUrl={donArtUrl || DEFAULT_DON_IMG}
            sleeveUrl={donBackUrl}
            faceDown={plan.faceDown}
            flipFrom={
              plan.flipAt === null
                ? undefined
                : {
                    faceDown: plan.initialFaceDown,
                    delay: plan.flipAt,
                    instant: plan.flipInstant,
                  }
            }
            interaction={{ tooltipDisabled: true }}
            style={FILL_TRANSITION_FRAME}
          />
        }
      />
    );
  }



  // Flight footprint depends on kind. DON tokens are smaller than cards and
  // stay DON-sized for the entire flight; card flights size to their
  // source/destination zone.
  //
  // A spotlight source takes its *logical* size token, not `fromRect`. The
  // registered spotlight element exits through `rotateY: 90` + `scale: 0.94`
  // (spotlight-overlay.tsx), and `getRect` reads a live
  // `getBoundingClientRect()`, so a dismissal sampled mid-exit measures a
  // collapsed, non-card-shaped box. The inner card is then forced to
  // 100%×100% of that box, which would paint the percentage radius as an
  // ellipse for the length of the flight. The token is the truth here: the
  // spotlight renders the card at exactly this size at rest.
  const spotlightSource = transition.spotlightSourceSize
    ? CARD_SIZES[transition.spotlightSourceSize]
    : null;
  const fromSlot =
    (measured(fromSlotRect) && fromRect === fromSlotRect) ||
    (isFromLook && measured(fromRect));
  const fromW = spotlightSource
      ? spotlightSource.width
      : fromSlot
        ? fromRect.width
        : (isFromHand ? HAND_CARD_W : BOARD_CARD_W) * boardScale;
  const fromH = spotlightSource
      ? spotlightSource.height
      : fromSlot
        ? fromRect.height
        : (isFromHand ? HAND_CARD_H : BOARD_CARD_H) * boardScale;
  const lookTarget = isLookBound && measured(toRect) ? toRect : null;
  const toW = lookTarget
    ? lookTarget.width
    : (isHandBound ? HAND_CARD_W : BOARD_CARD_W) * boardScale;
  const toH = lookTarget
    ? lookTarget.height
    : (isHandBound ? HAND_CARD_H : BOARD_CARD_H) * boardScale;

  const fromX = fromRect.left + (fromRect.width - fromW) / 2;
  const fromY = fromRect.top + (fromRect.height - fromH) / 2;

  // Variant tracks the destination footprint — the primitive's size token
  // matches the outer motion.div's animated `toW/toH` so the card settles
  // into the destination zone at exactly the right dimensions.
  const variant = isFromSpotlight
      ? "modal"
      : isHandBound
        ? "hand"
        : "field";

  const delay = transition.delay ?? 0;

  if (!isTransform && isCounterReveal) {
    // OPT-1103: one flight to the owner's trash, landing large; it holds
    // there, then settles to pile size. An opponent's card dips out of
    // their hand while it flips face-up.
    const pileBox = (): GhostBox =>
      centeredBox(
        zonePos.getRect(transition.toZoneKey) ?? destinationRect,
        BOARD_CARD_W * boardScale,
        BOARD_CARD_H * boardScale,
      );
    const revealBox = (): GhostBox => {
      const pile = pileBox();
      return revealOverPile(pile, counterReveal.landScale);
    };
    const flips = planFlight(transition).flipAt !== null;
    const fromTop = transition.fromZoneKey.startsWith("o-");
    const dipPx = flips
      ? (fromTop ? 1 : -1) * counterReveal.dipPx * boardScale
      : 0;
    return (
      <TravelGhost
        transition={transition}
        from={{ x: fromX, y: fromY, w: fromW, h: fromH }}
        resolveTarget={revealBox}
        variant="field"
        cardDb={cardDb}
        sleeveUrl={sleeveUrl}
        onComplete={onComplete}
        boardScale={boardScale}
        fromRotate={fromRotate}
        endRotate={0}
        dipPx={dipPx}
        settleTo={pileBox}
      />
    );
  }

  if (!isTransform) {
    const toZoneKey = transition.toZoneKey;
    const instanceId = transition.instanceId;
    // Cards arriving in hand aim at their own placeholder slot, read live so
    // the card and the reflowing hand settle together. Without a slot, fall
    // back to the end of the hand fan.
    const resolveTarget = (): GhostBox => {
      if (isHandBound && instanceId) {
        const slot = zonePos.getRect(handSlotZoneKey(toZoneKey, instanceId));
        if (measured(slot)) {
          return { x: slot.left, y: slot.top, w: slot.width, h: slot.height };
        }
      }
      const rect = zonePos.getRect(toZoneKey) ?? destinationRect;
      return {
        x: isHandBound ? rect.right - toW : rect.left + (rect.width - toW) / 2,
        y: rect.top + (rect.height - toH) / 2,
        w: toW,
        h: toH,
      };
    };
    return (
      <TravelGhost
        transition={transition}
        from={{ x: fromX, y: fromY, w: fromW, h: fromH }}
        resolveTarget={resolveTarget}
        variant={variant}
        cardDb={cardDb}
        sleeveUrl={sleeveUrl}
        onComplete={onComplete}
        boardScale={boardScale}
        fromRotate={fromRotate}
        endRotate={lifeLandingRotate !== 0 ? lifeLandingRotate : undefined}
      />
    );
  }

  // Transform-class cards dissolve at the source. Destination pile receipt
  // is owned by the pile components after this transition completes.
  // A battle K.O. (OPT-1174) brightens, blurs and sinks after the strike;
  // every other dissolve keeps the effect fizzle.
  const battleKo = !!transition.battleKo && !reducedMotion;
  const fizzle = reducedMotion
    ? cardFizzleReduced
    : battleKo
      ? cardBattleKO
      : cardFizzle;
  const animateTarget = battleKo
    ? {
        x: fromX,
        y: cardBattleKO.y.map((offset) => fromY + offset * boardScale),
        width: fromW,
        height: fromH,
        scale: [...cardBattleKO.scale],
        opacity: [...cardBattleKO.opacity],
        filter: battleKoRested
          ? battleKoFilterFrom(RESTED_BRIGHTNESS)
          : [...cardBattleKO.filter],
      }
    : {
        x: fromX,
        y: reducedMotion ? fromY : cardFizzle.y.map((offset) => fromY + offset),
        width: fromW,
        height: fromH,
        scale: reducedMotion ? 1 : [...cardFizzle.scale],
        opacity: [...fizzle.opacity],
      };
  const transitionConfig = { ...fizzle.transition, delay };

  const isFaceDown = !transition.cardId || transition.cardId === "hidden";

  return (
    <motion.div
      initial={{
        rotate: fromRotate,
        x: fromX,
        y: fromY,
        width: fromW,
        height: fromH,
        opacity: 1,
        scale: 1,
        ...(battleKo
          ? { filter: battleKoFilterFrom(battleKoRested ? RESTED_BRIGHTNESS : 1)[0] }
          : {}),
      }}
      animate={animateTarget}
      exit={{ opacity: 0 }}
      transition={transitionConfig}
      onAnimationComplete={onComplete}
      // The strike's shake and flash find a K.O.'d defender's ghost here.
      data-fx-card={transition.fxInstanceId}
      style={{
        position: "fixed",
        pointerEvents: "none",
        zIndex: 9999,
      }}
    >
      <Card
        variant={variant}
        size={transition.spotlightSourceSize}
        state="in-flight"
        data={
          transition.cardId && transition.cardId !== "hidden"
            ? { cardId: transition.cardId, cardDb }
            : undefined
        }
        faceDown={isFaceDown}
        sleeveUrl={sleeveUrl}
        interaction={{ tooltipDisabled: true }}
        style={FILL_TRANSITION_FRAME}
      />
    </motion.div>
  );
}

/**
 * Field cards last shown rested, kept after they leave the board (a card
 * that stands up is dropped). A K.O.'d card has left the board by the time
 * its ghost mounts, so the ghost reads its last shown state from here.
 */
function useLastRestedIds(
  rested: ReadonlySet<string> | undefined,
  active: ReadonlySet<string> | undefined,
): ReadonlySet<string> {
  const [known] = React.useState(() => new Set<string>());
  React.useLayoutEffect(() => {
    rested?.forEach((id) => known.add(id));
    active?.forEach((id) => known.delete(id));
  }, [known, rested, active]);
  return known;
}

/** The board navbar's bottom edge in viewport px, measured while flights
 *  run (0 when there is no navbar). */
function useNavbarBottom(active: boolean): number {
  const [bottom, setBottom] = React.useState(0);
  React.useLayoutEffect(() => {
    if (!active || typeof document === "undefined") return;
    const measure = () => {
      const navbar = document.querySelector("[data-board-navbar]");
      const next = navbar ? Math.max(0, navbar.getBoundingClientRect().bottom) : 0;
      setBottom((current) => (current === next ? current : next));
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [active]);
  return bottom;
}

export const CardAnimationLayer = React.memo(function CardAnimationLayer({
  transitions,
  cardDb,
  onComplete,
  sleeveUrls,
  donArtUrls,
  donBackUrls,
  boardScale = 1,
  restedInstanceIds,
  activeInstanceIds,
  onLookDeparture,
}: CardAnimationLayerProps) {
  const reducedMotion = useReducedMotion();
  const lastRestedIds = useLastRestedIds(restedInstanceIds, activeInstanceIds);
  const readyTransitions = transitions.filter(
    (transition) => transition.waitForSpotlightId === undefined
  );
  const navbarBottom = useNavbarBottom(readyTransitions.length > 0);
  if (readyTransitions.length === 0) return null;

  // The layer must escape any transformed parent so `position: fixed` resolves
  // to the viewport, not the scaled subtree (`<ScaledBoard>` applies
  // `transform: scale()`, which makes `fixed` behave like `absolute`). When a
  // `<PortalRoot>` is mounted by the shell (OPT-314/315), portal there;
  // otherwise render in place — the current layout has no transformed
  // ancestor for this layer, so this preserves today's behavior.
  //
  // Cards fly beneath the board's navbar, as the cards on the board do (an
  // opponent's hand tucks under it): the clip box starts at the navbar's
  // bottom edge, and its transformed inner frame keeps the ghosts' fixed
  // viewport coordinates while the box clips them (OPT-1056).
  const layer = (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[9999] overflow-hidden"
      style={{ top: navbarBottom }}
    >
      <div
        className="absolute inset-x-0"
        style={{ top: -navbarBottom, bottom: 0, transform: "translateZ(0)" }}
      >
      <AnimatePresence>
        {readyTransitions.map((t) => (
          <FlyingCard
            key={t.id}
            transition={t}
            cardDb={cardDb}
            onComplete={() => onComplete(t.id)}
            sleeveUrl={sleeveUrls?.[t.playerIndex] ?? null}
            donArtUrl={donArtUrls?.[t.playerIndex] ?? null}
            donBackUrl={donBackUrls?.[t.playerIndex] ?? null}
            reducedMotion={reducedMotion ?? false}
            boardScale={boardScale}
            restedInstanceIds={restedInstanceIds}
            lastRestedIds={lastRestedIds}
            onLookDeparture={onLookDeparture}
          />
        ))}
      </AnimatePresence>
      </div>
    </div>
  );

  const container = getPortalContainer();
  return container ? createPortal(layer, container) : layer;
});
