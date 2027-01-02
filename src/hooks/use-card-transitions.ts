"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import type { CardInstance, GameEvent } from "@shared/game-types";
import type { ZonePositionRegistry } from "@/contexts/zone-position-context";
import {
  counterEventInstanceIds,
  findLatestSpotlight,
  isCounterEventActivation,
  spotlightCardZoneKey,
  type SpotlightCard,
  type SpotlightPresentation,
} from "@/lib/game/spotlight";
import { boardZonePrefix } from "@/components/game/board-layout/board-geometry";
import {
  flipSeconds,
  assignPileFlips,
  zoneFaceDown,
  type FlightFlip,
} from "@/lib/game/card-motion";
import { cardStagger, cardTravel, counterReveal } from "@/lib/motion";
import { isPickCardZoneKey } from "@/lib/game/hidden-zone-pick";
import {
  EMPTY_DECK_LOOK_INDEX,
  lookSlotZoneKey,
  type DeckLookIndex,
} from "@/lib/game/deck-look";
import {
  spotlightDwellMs,
  buildEventTimeline,
  eventOffsetMs,
  isNamedDeckTrash,
} from "@/lib/game/event-timeline";
import { motionTime } from "@/lib/animation-speed";
import { undoTransitions } from "@/lib/game/undo-transitions";

export interface CardTransition {
  id: string;
  /** Card ID for rendering. Null means render face-down (sleeve). */
  cardId: string | null;
  /** Instance ID of the card in its destination zone (for exact placeholder matching). */
  instanceId: string | null;
  fromZoneKey: string;
  toZoneKey: string;
  playerIndex: 0 | 1;
  startedAt: number;
  /** Transform dissolves at its source without a flight path. `don-attach`
   *  renders a DON token flying from the DON pool and sliding under the
   *  destination card. `don-return` is the Refresh Phase reverse (OPT-1058):
   *  an attached DON!! slides out from under its card to its own cost-area
   *  slot (`instanceId` is the DON!!) and lands rested. `don-move` renders a
   *  DON token flying between the DON!! deck and the cost area (DON!! Phase
   *  placement, DON!! -X returns). An omitted kind is a standard travel
   *  transition. */
  kind?: "transform" | "don-attach" | "don-return" | "don-move";
  /** Flight start delay in seconds. Carries the event's beat offset in the
   *  update's playback timeline (OPT-1040) plus any sibling fan-out, so
   *  multi-card draws and multi-DON attachments land one after another. */
  delay?: number;
  /** For `kind: "don-move"`, the DON!! that travels (OPT-1057). The flight
   *  leaves from, or lands in, that token's own cost-area slot. */
  donInstanceId?: string;
  /** For `kind: "don-attach"`, the target character's instanceId (used by
   *  consumers to offset the displayed DON count until the token lands).
   *  For `kind: "don-return"`, the card the DON!! comes off. Either way it is
   *  the card the token passes beneath. Split out from `instanceId` so a
   *  DON!! target is distinguishable from a target-zone card. */
  targetInstanceId?: string;
  /** For `kind: "don-attach"`, where the DON!! lands in its card's given
   *  stack, counted from the end (1 = the last DON!!). The stack already
   *  holds every DON!! the state gave, the ones still flying drawn hidden,
   *  so the flight lands in its own place (OPT-1069). */
  donStackFromEnd?: number;
  /** Number of destination cards represented by this visual. Count-only
   *  transform events use one fizzle plus an aggregated pile receipt. */
  arrivalCount?: number;
  /** Character arrival orientation, matching the authoritative CARD_PLAYED event. */
  playedRested?: boolean;
  /** A transition sourced from the public spotlight waits until that
   *  spotlight yields, preserving its dwell and waiting-player contract. */
  waitForSpotlightId?: string;
  /** Spotlight cards can be preview- or modal-sized; the animation ghost
   *  must preserve that source footprint before it travels or dissolves. */
  spotlightSourceSize?: "modal" | "preview";
  /** Side the card shows the viewer where it starts (OPT-1054). Deck, DON!!
   *  deck and the opponent's hand are face-down; Life follows the event's
   *  `sourceFace` when present. */
  sourceFaceDown?: boolean;
  /** Side the destination zone needs (OPT-1054). */
  destinationFaceDown?: boolean;
  /** Set when the card turns over before it travels (OPT-1054): `turn`
   *  flips in place; `under` sat under a pile's flipping top card and is
   *  dealt already turned (see `assignPileFlips`). */
  flip?: FlightFlip;
  /** For `flip: "under"`, seconds after mount when the top card's flip ends
   *  and this card swaps to its destination side. */
  pileFlipAt?: number;
  /** Turns over during its flight, not before it (a look fan's card,
   *  OPT-1128). See `planFlight`. */
  flipInFlight?: boolean;
  /** Stay invisible until `delay` (OPT-1056). A card leaving the look fan
   *  shows its fan slot until then, and may not have arrived there yet. */
  hiddenUntilDelay?: boolean;
  /** The card travels face-up and turns face-down where it lands (a
   *  revealed pick joining the opponent's hand, OPT-1056). */
  landFaceDown?: boolean;
  /** A played Counter (OPT-1103): it flies from the hand to its owner's
   *  trash, lands enlarged, holds so both players can read it, then settles
   *  onto the pile. Reduced motion skips the flight but keeps the hold. */
  counterReveal?: boolean;
  /** A Character K.O.'d in battle (OPT-1174): it takes the strike's hit
   *  where it stood, then plays the battle K.O. (`cardBattleKO`) instead of
   *  the effect dissolve. `fxInstanceId` is the card's field instance, which
   *  the strike finds the ghost by. */
  battleKo?: boolean;
  fxInstanceId?: string;
}

export type ReceivedHands = readonly [
  readonly CardInstance[],
  readonly CardInstance[],
];

export function receivedHandsByPlayerIndex(
  bottomHand: readonly CardInstance[],
  topHand: readonly CardInstance[],
  bottomPlayerIndex: 0 | 1,
): ReceivedHands {
  return bottomPlayerIndex === 0
    ? [bottomHand, topHand]
    : [topHand, bottomHand];
}

/** Queued flights kept at once. A long effect chain queues its later beats
 *  up front, so this must cover a whole update's playback (OPT-1040). */
const MAX_CONCURRENT = 24;
// Safety net past a transition's own start delay (OPT-1040): the flip that
// precedes a turned-over flight (260ms) plus the longest flight (420ms)
// before the flight completes, with margin (OPT-1054). `onComplete` is the
// normal cleanup path.
const AUTO_EXPIRE_MS = 1500;
/** A Counter reveal holds and settles on the trash after its flight
 *  (OPT-1103): its safety net is that much longer. */
const counterRevealExtraMs = () =>
  counterReveal.holdMs + counterReveal.settleMs;

/** How long one Counter reveal takes from its start, in ms. */
export function counterRevealLengthMs(reducedMotion: boolean): number {
  const settle = counterReveal.holdMs + counterReveal.settleMs;
  if (reducedMotion) return settle;
  return Math.round(flipSeconds() * 1000) + cardTravel.maxMs + settle;
}

/** A Counter dropped on a card starts its reveal from that card (OPT-1103).
 *  Only a Character Counter's event names its target. */
export function counterFromDropTarget(
  transition: CardTransition,
  event: GameEvent,
  zoneRegistry: ZonePositionRegistry | null,
): CardTransition {
  if (event.type !== "COUNTER_USED" || !zoneRegistry) return transition;
  const targetId = event.payload.counterTargetInstanceId;
  const zone = targetId ? zoneRegistry.getCardZone(targetId) : null;
  return zone ? { ...transition, fromZoneKey: zone } : transition;
}

/** Per-token stagger inside a count-N expansion (DON!! attach, Life to deck),
 *  matching the timeline's sibling stagger (OPT-1054 `cardStagger`): DON!!
 *  tokens and draws deal `drawMs` apart, moves into a stacked pile `pileMs`
 *  apart, any other travel `defaultMs` apart. */
function staggerMs(transition: Pick<CardTransition, "kind" | "toZoneKey">): number {
  if (transition.kind === "don-attach" || transition.kind === "don-move") {
    return cardStagger.drawMs;
  }
  if (transition.toZoneKey.endsWith("-hand")) return cardStagger.drawMs;
  if (/-(deck|trash|life)$/.test(transition.toZoneKey)) return cardStagger.pileMs;
  return cardStagger.defaultMs;
}

/** CARD_TRASHED `reason` values that originate from the life zone. The engine
 *  emits these without `from`, so the visual layer infers the source from the
 *  reason. Sandbox scenarios may set `from: "LIFE"` explicitly instead. */
const LIFE_TRASH_REASONS = new Set(["face_up_life", "life_trash"]);

let transitionCounter = 0;
function nextId() {
  return `ct-${++transitionCounter}`;
}

/** Map game event types to source/destination zone key patterns. Returns
 *  one or more transitions (multi-DON attachments produce `count` entries).
 *  Exported for unit testing. */
export function eventToTransitions(
  event: GameEvent,
  bottomPlayerIndex: 0 | 1,
  zoneRegistry: ZonePositionRegistry | null,
  spotlight: SpotlightPresentation | null = null,
  receivedHands?: ReceivedHands,
  deckLooks: DeckLookIndex = EMPTY_DECK_LOOK_INDEX,
): CardTransition[] {
  const look = deckLookTransitions(
    event,
    bottomPlayerIndex,
    zoneRegistry,
    receivedHands,
    deckLooks,
  );
  if (look) return look;

  if (event.type === "UNDO_APPLIED") {
    return undoTransitions(event, bottomPlayerIndex, zoneRegistry, nextId);
  }

  const single = eventToTransition(
    event,
    bottomPlayerIndex,
    zoneRegistry,
    spotlight,
    receivedHands,
  );
  if (single) return [single];

  // DON_GIVEN_TO_CARD fans out into `count` staggered token flights.
  if (event.type === "DON_GIVEN_TO_CARD") {
    const { playerIndex } = event;
    const prefix = boardZonePrefix(playerIndex, bottomPlayerIndex);
    const targetId = event.payload.targetInstanceId;
    if (!targetId || !zoneRegistry) return [];
    const toZoneKey = zoneRegistry.getCardZone(targetId);
    if (!toZoneKey) return [];
    const count = Math.max(1, event.payload.count ?? 1);
    const startedAt = Date.now();
    const out: CardTransition[] = [];
    for (let i = 0; i < count; i++) {
      out.push({
        id: nextId(),
        cardId: null,
        instanceId: null,
        fromZoneKey: `${prefix}-don`,
        toZoneKey,
        playerIndex,
        startedAt,
        kind: "don-attach",
        delay: (i * cardStagger.drawMs) / 1000,
        targetInstanceId: targetId,
        donStackFromEnd: count - i,
      });
    }
    return out;
  }

  // DON!! deck <-> field (OPT-1057). DON!! Phase placement and DON!!-adding
  // effects deal tokens off the face-down DON!! deck: the top one flips on
  // the pile and the ones under it come off already face-up
  // (`assignPileFlips`). A return to the DON!! deck flips each DON!!
  // face-down where it is, then flies it into the pile. The Refresh Phase
  // return (`to: "COST_AREA"`) is not a DON!! deck move and has no flight
  // here.
  if (event.type === "DON_PLACED_ON_FIELD") {
    const { playerIndex } = event;
    const prefix = boardZonePrefix(playerIndex, bottomPlayerIndex);
    const ids = event.payload.donInstanceIds ?? [];
    const count = Math.max(1, event.payload.count ?? ids.length);
    return makeDonMoves(
      Array.from({ length: count }, (_, i) => ({
        fromZoneKey: `${prefix}-don-deck`,
        donInstanceId: ids[i],
      })),
      `${prefix}-don`,
      playerIndex,
      { sourceFaceDown: true, destinationFaceDown: false },
    );
  }
  if (event.type === "DON_DETACHED") {
    const p = event.payload ?? {};
    const count = p.count ?? 0;
    if (p.to === "COST_AREA" || count <= 0) return [];
    const { playerIndex } = event;
    const prefix = boardZonePrefix(playerIndex, bottomPlayerIndex);
    const ids = p.donInstanceIds ?? [];
    // Older events carry only a count: they leave from the cost area.
    const fromCostArea = p.fromCostArea ?? (p.sources ? 0 : count);
    const sources: { fromZoneKey: string; donInstanceId?: string }[] = [];
    for (let i = 0; i < fromCostArea; i++) {
      sources.push({ fromZoneKey: `${prefix}-don`, donInstanceId: ids[i] });
    }
    for (const source of p.sources ?? []) {
      // Attached DON!! leave from under the card they were given to.
      const host =
        zoneRegistry?.getCardZone(source.cardInstanceId) ?? `${prefix}-leader`;
      for (let i = 0; i < source.count; i++) {
        sources.push({ fromZoneKey: host });
      }
    }
    return makeDonMoves(sources, `${prefix}-don-deck`, playerIndex, {
      sourceFaceDown: false,
      destinationFaceDown: true,
    });
  }

  // LIFE_CARD_TO_DECK: face-down life cards travel to the bottom of the
  // owner's deck. Mirror the count-N expansion so it reads like a small
  // sequence rather than a single ghost.
  if (event.type === "LIFE_CARD_TO_DECK") {
    const { playerIndex } = event;
    const prefix = boardZonePrefix(playerIndex, bottomPlayerIndex);
    const count = Math.max(1, event.payload.count ?? 1);
    return makeFaceDownBurst(
      count,
      `${prefix}-life`,
      `${prefix}-deck`,
      playerIndex,
      "travel"
    );
  }

  // OPT-1059: a deck trash (mill) names the cards it moved. Trashed cards are
  // public, so each one travels face-up: the top card flips on the deck and
  // the cards under it come off already turned (`assignPileFlips`), dealt
  // `cardStagger.pileMs` apart, and the trash takes them all as one +N.
  if (event.type === "CARD_TRASHED" && isNamedDeckTrash(event)) {
    const { playerIndex } = event;
    const prefix = boardZonePrefix(playerIndex, bottomPlayerIndex);
    const startedAt = Date.now();
    return (event.payload.cards ?? []).map((card, i) => ({
      id: nextId(),
      cardId: card.cardId,
      instanceId: card.instanceId,
      fromZoneKey: `${prefix}-deck`,
      toZoneKey: `${prefix}-trash`,
      playerIndex,
      startedAt,
      delay: (i * cardStagger.pileMs) / 1000,
      sourceFaceDown: true,
      destinationFaceDown: false,
    }));
  }

  // Count-only trash events do not expose individual cards. Represent the
  // batch with one face-down source fizzle and carry the full arrival count
  // to the destination pile receipt. Instance- or card-bearing events must
  // stay on the singular path above so they retain their real source zone.
  if (
    event.type === "CARD_TRASHED" &&
    !event.payload.cardId &&
    !event.payload.cardInstanceId &&
    !event.payload.newCardInstanceId
  ) {
    const { playerIndex } = event;
    const prefix = boardZonePrefix(playerIndex, bottomPlayerIndex);
    const count = Math.max(1, event.payload.count ?? 1);
    return makeFaceDownBurst(
      count,
      trashSourceZone(event.payload.from, event.payload.reason, prefix),
      `${prefix}-trash`,
      playerIndex,
      "transform"
    );
  }

  return [];
}

/**
 * OPT-1056: flights into and out of the look fan. The look event deals its
 * cards from the deck into the fan slots; a departing event leaves from the
 * slot `deck-look.ts` assigned to it. Returns null for events that do not
 * touch a fan.
 */
function deckLookTransitions(
  event: GameEvent,
  bottomPlayerIndex: 0 | 1,
  zoneRegistry: ZonePositionRegistry | null,
  receivedHands: ReceivedHands | undefined,
  deckLooks: DeckLookIndex,
): CardTransition[] | null {
  const prefix = boardZonePrefix(event.playerIndex, bottomPlayerIndex);
  const deckKey = `${prefix}-deck`;
  const startedAt = Date.now();

  if (event.type === "DECK_TOP_LOOKED") {
    const look = deckLooks.arrivals.get(event.timestamp);
    if (!look) return null;
    return look.cardIds.map((cardId, index) => ({
      id: nextId(),
      cardId,
      instanceId: null,
      fromZoneKey: deckKey,
      toZoneKey: lookSlotZoneKey(prefix, look, index),
      playerIndex: event.playerIndex,
      startedAt,
      // One beat with the prompt (OPT-1128): the cards deal `fanMs` apart
      // straight to their places, and the looking player's cards turn
      // face-up on the way. Everyone else's fan stays face-down.
      delay: (index * cardStagger.fanMs) / 1000,
      sourceFaceDown: true,
      destinationFaceDown: look.faceDown,
      flipInFlight: true,
    }));
  }

  const source = deckLooks.departures.get(event.timestamp);
  if (!source) return null;
  const { look, slots } = source;

  if (event.type === "CARDS_PLACED_IN_DECK") {
    // The rest leave on their own beat, once the fan has closed up behind
    // the pick, and turn face-down on their way back (OPT-1128).
    return slots.map((slot, index) => ({
      id: nextId(),
      cardId: look.cardIds[slot] ?? null,
      instanceId: null,
      fromZoneKey: lookSlotZoneKey(prefix, look, slot),
      toZoneKey: deckKey,
      playerIndex: event.playerIndex,
      startedAt,
      delay: (index * cardStagger.pileMs) / 1000,
      sourceFaceDown: look.faceDown,
      destinationFaceDown: true,
      flipInFlight: true,
      hiddenUntilDelay: true,
    }));
  }

  const single = eventToTransition(
    event,
    bottomPlayerIndex,
    zoneRegistry,
    null,
    receivedHands,
  );
  const slot = slots[0];
  if (!single || slot === undefined) return null;
  // A pick revealed to both players leaves the fan face-up, travels
  // face-up and turns face-down only once it is in its owner's hand.
  const reveal = [...look.reveals.values()].find((r) => r.slot === slot);
  if (reveal && look.faceDown) {
    return [
      {
        ...single,
        kind: undefined,
        cardId: reveal.cardId,
        fromZoneKey: lookSlotZoneKey(prefix, look, slot),
        sourceFaceDown: false,
        destinationFaceDown: false,
        landFaceDown: true,
        hiddenUntilDelay: true,
      },
    ];
  }
  return [
    {
      ...single,
      // A trashed fan card travels to the trash instead of dissolving.
      kind: undefined,
      fromZoneKey: lookSlotZoneKey(prefix, look, slot),
      sourceFaceDown: look.faceDown,
      hiddenUntilDelay: true,
    },
  ];
}

/** DON!! token flights between the DON!! deck and the field (OPT-1057),
 *  dealt one `drawMs` stagger apart (returns to the deck stack `pileMs`
 *  apart). A DON!! with a known id leaves from (or
 *  lands in) its own cost-area slot. */
function makeDonMoves(
  sources: readonly { fromZoneKey: string; donInstanceId?: string }[],
  toZoneKey: string,
  playerIndex: 0 | 1,
  sides: { sourceFaceDown: boolean; destinationFaceDown: boolean },
): CardTransition[] {
  const startedAt = Date.now();
  return sources.map((source, i) => ({
    id: nextId(),
    cardId: null,
    instanceId: null,
    fromZoneKey: source.fromZoneKey,
    toZoneKey,
    playerIndex,
    startedAt,
    kind: "don-move" as const,
    // Returns stack into the DON!! deck 70ms apart (OPT-1132, prototype).
    delay:
      (i *
        (sides.destinationFaceDown ? cardStagger.pileMs : cardStagger.drawMs)) /
      1000,
    ...(source.donInstanceId ? { donInstanceId: source.donInstanceId } : {}),
    ...sides,
  }));
}

/** Helper for count-N face-down flights between two static zones. Each
 *  token gets its own per-token delay so the sequence fans out instead of
 *  landing in a single instant; the timeline's beat offset rides on top. */
function makeFaceDownBurst(
  count: number,
  fromZoneKey: string,
  toZoneKey: string,
  playerIndex: 0 | 1,
  kind: "travel" | "transform" = "travel"
): CardTransition[] {
  const startedAt = Date.now();
  if (kind === "transform") {
    return [
      {
        id: nextId(),
        cardId: null,
        instanceId: null,
        fromZoneKey,
        toZoneKey,
        playerIndex,
        startedAt,
        kind: "transform",
        arrivalCount: count,
      },
    ];
  }
  const out: CardTransition[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      id: nextId(),
      cardId: null,
      instanceId: null,
      fromZoneKey,
      toZoneKey,
      playerIndex,
      startedAt,
      delay: (i * staggerMs({ toZoneKey })) / 1000,
    });
  }
  return out;
}

function trashSourceZone(
  from: string | undefined,
  reason: string,
  prefix: "p" | "o"
): string {
  switch (from?.toUpperCase()) {
    case "HAND":
      return `${prefix}-hand`;
    case "LIFE":
      return `${prefix}-life`;
    case "DECK":
      return `${prefix}-deck`;
    case "STAGE":
      return `${prefix}-stage`;
    case "LEADER":
      return `${prefix}-leader`;
    case "CHARACTER":
      return `${prefix}-char-2`;
  }

  if (LIFE_TRASH_REASONS.has(reason)) return `${prefix}-life`;
  if (reason === "mill" || reason === "search_trash") {
    return `${prefix}-deck`;
  }
  // Legacy count-only cost/effect events predate the explicit `from` field;
  // those overwhelmingly originate in hand. New worker events set `from`.
  return `${prefix}-hand`;
}

/** Board zone a provenance `sourceZone` names, for events whose source
 *  instance is no longer on the board (OPT-1059). Characters fall back to
 *  the middle slot, as the other field events do. */
function provenanceZone(
  sourceZone: string | undefined,
  prefix: "p" | "o",
): string | null {
  switch (sourceZone) {
    case "HAND":
      return `${prefix}-hand`;
    case "DECK":
      return `${prefix}-deck`;
    case "TRASH":
      return `${prefix}-trash`;
    case "LIFE":
      return `${prefix}-life`;
    case "STAGE":
      return `${prefix}-stage`;
    case "LEADER":
      return `${prefix}-leader`;
    case "CHARACTER":
      return `${prefix}-char-2`;
    default:
      return null;
  }
}

/** Zones whose cards are public to both players: the field and the trash. */
function isPublicZone(zoneKey: string): boolean {
  return /^[po]-(char-\d+|leader|stage|trash)$/.test(zoneKey);
}

/** A received hand is face-down for this viewer when every card in it is
 *  redacted; undefined (fall back to the board side) when it is unknown or
 *  empty. */
function receivedHandFaceDown(
  hand: readonly CardInstance[] | undefined,
): boolean | undefined {
  if (!hand || hand.length === 0) return undefined;
  return hand.every((card) => card.cardId === "hidden");
}

function matchSpotlightCard(
  spotlight: SpotlightPresentation | null,
  playerIndex: 0 | 1,
  cardId: string | null,
  instanceId: string | null
): SpotlightCard | null {
  if (!spotlight || spotlight.playerIndex !== playerIndex) return null;

  if (instanceId) {
    const exact = spotlight.cards.find(
      (card) => card.instanceId === instanceId
    );
    if (exact) return exact;
  }

  if (!cardId) return null;
  const matchingIds = spotlight.cards.filter((card) => card.cardId === cardId);
  return matchingIds.length === 1 ? matchingIds[0] : null;
}

function eventToTransition(
  event: GameEvent,
  bottomPlayerIndex: 0 | 1,
  zoneRegistry: ZonePositionRegistry | null,
  spotlight: SpotlightPresentation | null,
  receivedHands?: ReceivedHands,
): CardTransition | null {
  const { type, playerIndex } = event;
  const prefix = boardZonePrefix(playerIndex, bottomPlayerIndex);

  let from: string | null = null;
  let to: string | null = null;
  let cardId: string | null = null;
  let cardInstanceId: string | null = null;
  let kind: CardTransition["kind"];
  // Life takes either side; events that say which one set this (OPT-1054).
  let lifeFaceDown: boolean | undefined;
  // The source side is unknown: plan no flip, so the ghost shows its
  // destination side for the whole move.
  let sourceSideUnknown = false;
  let counterReveal = false;

  switch (type) {
    case "CARD_PLAYED": {
      const p = event.payload;
      cardId = p.cardId;
      cardInstanceId = p.cardInstanceId;
      from = `${prefix}-hand`;
      if (p.zone === "STAGE") {
        to = `${prefix}-stage`;
      } else if (p.zone === "TRASH") {
        // Event plays publish EVENT_ACTIVATED_FROM_HAND immediately after
        // CARD_PLAYED. That public event owns the spotlight-linked transform;
        // handling both would duplicate the same trash arrival.
        return null;
      } else {
        const resolvedZone = cardInstanceId && zoneRegistry
          ? zoneRegistry.getCardZone(cardInstanceId)
          : null;
        to = resolvedZone ?? `${prefix}-char-2`;
      }
      break;
    }
    case "EVENT_ACTIVATED_FROM_HAND": {
      const p = event.payload;
      cardId = p.cardId ?? null;
      cardInstanceId = p.cardInstanceId;
      from = `${prefix}-hand`;
      to = `${prefix}-trash`;
      kind = "transform";
      break;
    }
    case "CARD_KO": {
      cardId = event.payload.cardId;
      const sourceInstanceId = event.payload.cardInstanceId;
      cardInstanceId = event.payload.newCardInstanceId ?? sourceInstanceId;
      const resolvedZone =
        sourceInstanceId && zoneRegistry
          ? zoneRegistry.getCardZone(sourceInstanceId)
          : null;
      from = resolvedZone ?? `${prefix}-char-2`;
      to = `${prefix}-trash`;
      kind = "transform";
      break;
    }
    case "CARD_TRASHED": {
      const p = event.payload;
      cardId = p.cardId ?? null;
      const sourceInstanceId = p.cardInstanceId ?? null;
      cardInstanceId = p.newCardInstanceId ?? sourceInstanceId;
      if (!cardId && !sourceInstanceId && !p.newCardInstanceId) return null;
      const resolvedZone =
        sourceInstanceId && zoneRegistry
          ? zoneRegistry.getCardZone(sourceInstanceId)
          : null;
      from = resolvedZone ?? trashSourceZone(p.from, p.reason, prefix);
      to = `${prefix}-trash`;
      kind = "transform";
      break;
    }
    case "COUNTER_USED": {
      // OPT-1103: every Counter, Character or Event, reveals on the trash.
      const p = event.payload;
      if (!p.cardId || p.cardId === "hidden") return null;
      cardId = p.cardId;
      cardInstanceId = p.cardInstanceId ?? null;
      from = `${prefix}-hand`;
      to = `${prefix}-trash`;
      counterReveal = true;
      break;
    }
    case "CARD_DRAWN": {
      cardId = event.payload.cardId;
      cardInstanceId = event.payload.cardInstanceId ?? null;
      from = `${prefix}-deck`;
      to = `${prefix}-hand`;
      break;
    }
    case "CARD_RETURNED_TO_HAND": {
      const p = event.payload;
      cardId = p.cardId;
      const sourceInstanceId = p.cardInstanceId;
      cardInstanceId = p.newCardInstanceId ?? sourceInstanceId;
      if (p.source === "TRASH") {
        // A card picked from a fan or grid leaves from where it was shown
        // (OPT-1097); otherwise from the trash pile.
        const pickZone =
          sourceInstanceId && zoneRegistry
            ? zoneRegistry.getCardZone(sourceInstanceId)
            : null;
        from = isPickCardZoneKey(pickZone) && pickZone ? pickZone : `${prefix}-trash`;
      } else {
        const resolvedZone =
          sourceInstanceId && zoneRegistry
            ? zoneRegistry.getCardZone(sourceInstanceId)
            : null;
        from =
          resolvedZone ??
          provenanceZone(p.sourceZone, prefix) ??
          `${prefix}-char-2`;
      }
      to = `${prefix}-hand`;
      break;
    }
    case "CARD_ADDED_TO_HAND_FROM_LIFE": {
      cardId = event.payload.cardId ?? null;
      cardInstanceId = event.payload.cardInstanceId ?? null;
      from = `${prefix}-life`;
      to = `${prefix}-hand`;
      // The instance id is the new hand id, so the Life side comes from the
      // payload's `sourceFace` (OPT-1059). Events written before it carry no
      // face: plan no flip for those.
      if (event.payload.sourceFace) {
        lifeFaceDown = event.payload.sourceFace === "DOWN";
      } else {
        sourceSideUnknown = true;
      }
      break;
    }
    case "CARD_ADDED_TO_LIFE": {
      // OPT-1059: a card added to Life travels to the top of the pile. Life
      // takes either side; a face-down add flips at its source first.
      const p = event.payload;
      cardId = p.cardId ?? null;
      const sourceInstanceId = p.cardInstanceId;
      cardInstanceId = p.newCardInstanceId ?? sourceInstanceId;
      lifeFaceDown = p.face !== "UP";
      const resolvedZone =
        sourceInstanceId && zoneRegistry
          ? zoneRegistry.getCardZone(sourceInstanceId)
          : null;
      from = resolvedZone ?? provenanceZone(p.sourceZone, prefix);
      to = `${prefix}-life`;
      break;
    }
    case "CARD_RETURNED_TO_DECK": {
      const p = event.payload;
      cardId = p.cardId ?? null;
      const sourceInstanceId = p.cardInstanceId;
      cardInstanceId = p.newCardInstanceId ?? sourceInstanceId;
      if (p.sourceFace) lifeFaceDown = p.sourceFace === "DOWN";
      const resolvedZone =
        sourceInstanceId && zoneRegistry
          ? zoneRegistry.getCardZone(sourceInstanceId)
          : null;
      from = resolvedZone ?? `${prefix}-char-2`;
      to = `${prefix}-deck`;
      break;
    }
    default:
      return null;
  }

  if (!from || !to) return null;

  if (to.endsWith("-hand") && receivedHands) {
    const receivedHand = receivedHands[playerIndex];
    const receivedCard = cardInstanceId
      ? receivedHand.find((card) => card.instanceId === cardInstanceId)
      : receivedHand.length === 1
        ? receivedHand[0]
        : undefined;
    // The destination projection is the sole art authority. If it cannot
    // identify this transition unambiguously, render a face-down ghost rather
    // than trusting an event payload whose redaction may differ. A card
    // leaving a public zone (the field, the trash) for a hand this viewer
    // cannot see keeps its public face for the flip at its source; it lands
    // face-down (OPT-1059).
    const leavesPublicForHiddenHand =
      !receivedCard &&
      zoneFaceDown(to, { handFaceDown: receivedHandFaceDown(receivedHand) }) &&
      isPublicZone(from) &&
      !!cardId &&
      cardId !== "hidden";
    cardId = receivedCard?.cardId ?? (leavesPublicForHiddenHand ? cardId : null);
  }

  const allowSpotlightCardIdFallback =
    type === "CARD_DRAWN" ||
    type === "CARD_RETURNED_TO_HAND" ||
    type === "CARD_ADDED_TO_HAND_FROM_LIFE" ||
    type === "CARD_RETURNED_TO_DECK" ||
    type === "CARD_ADDED_TO_LIFE";
  const spotlightCard =
    type === "CARD_KO" || counterReveal
      ? null
      : matchSpotlightCard(
          spotlight,
          playerIndex,
          cardId,
          allowSpotlightCardIdFallback ? null : cardInstanceId
        );
  if (spotlightCard) {
    from = spotlightCardZoneKey(spotlight!.id, spotlightCard);
  }

  const handFaceDown = receivedHandFaceDown(receivedHands?.[playerIndex]);
  return {
    id: nextId(),
    cardId,
    instanceId: cardInstanceId,
    fromZoneKey: from,
    toZoneKey: to,
    playerIndex,
    startedAt: Date.now(),
    kind,
    sourceFaceDown: sourceSideUnknown
      ? zoneFaceDown(to, { handFaceDown, lifeFaceDown })
      : zoneFaceDown(from, { handFaceDown, lifeFaceDown }),
    destinationFaceDown: zoneFaceDown(to, { handFaceDown, lifeFaceDown }),
    playedRested: event.type === "CARD_PLAYED" ? event.payload.playedRested : undefined,
    ...(counterReveal ? { counterReveal: true } : {}),
    ...(event.type === "CARD_KO" && event.payload.cause === "BATTLE"
      ? { battleKo: true, fxInstanceId: event.payload.cardInstanceId }
      : {}),
    waitForSpotlightId: spotlightCard ? spotlight!.id : undefined,
    spotlightSourceSize: spotlightCard
      ? spotlight!.cards.length === 1
        ? "preview"
        : "modal"
      : undefined,
  };
}

export interface TimedTransition {
  transition: CardTransition;
  /** The source event's start offset in the playback timeline, in ms. */
  offsetMs: number;
}

/**
 * Turn timeline offsets into flight delays (OPT-1040). A transition that waits
 * for a spotlight starts when the spotlight yields, so its delay counts from
 * the spotlight's release instead of the update's arrival.
 *
 * Pure helper — exported for unit tests.
 */
export function applyTimelineDelays(
  batch: readonly TimedTransition[],
  spotlight: { id: string; releaseOffsetMs: number } | null
): CardTransition[] {
  return batch.map(({ transition, offsetMs }) => {
    const waitsForBatchSpotlight =
      spotlight !== null && transition.waitForSpotlightId === spotlight.id;
    const beatMs = waitsForBatchSpotlight
      ? Math.max(0, offsetMs - spotlight.releaseOffsetMs)
      : offsetMs;
    if (beatMs <= 0) return transition;
    return { ...transition, delay: (transition.delay ?? 0) + beatMs / 1000 };
  });
}

export function useCardTransitions(
  eventLog: GameEvent[],
  bottomPlayerIndex: 0 | 1,
  isDragging: boolean,
  zoneRegistry?: ZonePositionRegistry | null,
  activeSpotlight: SpotlightPresentation | null = null,
  receivedHands?: ReceivedHands,
  deckLooks: DeckLookIndex = EMPTY_DECK_LOOK_INDEX,
) {
  const [transitions, setTransitions] = useState<CardTransition[]>([]);
  const reducedMotion = useReducedMotion();
  // Track the highest timestamp we've processed. Using timestamps (instead of
  // array length) keeps dedup stable when the server sends a reconstructed
  // eventLog with the same length but different content.
  const lastTimestampRef = useRef<number | null>(null);
  const dragCooldownRef = useRef(false);
  const previousSpotlightIdRef = useRef<string | null>(null);

  // Spotlight-linked transitions remain queued throughout the dwell/waiting
  // state. Releasing the spotlight resets their expiry clock and makes them
  // eligible for the animation layer on the next render.
  useEffect(() => {
    const currentId = activeSpotlight?.id ?? null;
    const previousId = previousSpotlightIdRef.current;
    previousSpotlightIdRef.current = currentId;
    if (!previousId || previousId === currentId) return;

    queueMicrotask(() => {
      setTransitions((prev) =>
        prev.map((transition) => {
          if (transition.waitForSpotlightId !== previousId) return transition;
          const released = { ...transition };
          delete released.waitForSpotlightId;
          return { ...released, startedAt: Date.now() };
        })
      );
    });
  }, [activeSpotlight?.id]);

  // After a drag ends, suppress animations briefly so the server-confirmed
  // state update doesn't produce a redundant ghost card.
  useEffect(() => {
    if (isDragging) {
      dragCooldownRef.current = true;
    } else if (dragCooldownRef.current) {
      const timer = setTimeout(() => {
        dragCooldownRef.current = false;
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [isDragging]);

  // Hand ids seen at the last run, per player: a hand-bound card whose
  // event cannot name its new hand instance (an opponent's redacted draw)
  // lands in the hand card that just appeared (OPT-1056).
  const handIdsRef = useRef<[Set<string>, Set<string>] | null>(null);
  // When the last queued Counter reveal settles, in epoch ms (OPT-1103).
  const revealBusyUntilRef = useRef(0);

  // Detect new events and create transitions
  useEffect(() => {
    const handIds: [Set<string>, Set<string>] = [
      new Set((receivedHands?.[0] ?? []).map((card) => card.instanceId)),
      new Set((receivedHands?.[1] ?? []).map((card) => card.instanceId)),
    ];
    const previousHandIds = handIdsRef.current ?? handIds;
    handIdsRef.current = handIds;
    const newHandIds = ([0, 1] as const).map((player) =>
      (receivedHands?.[player] ?? [])
        .map((card) => card.instanceId)
        .filter((id) => !previousHandIds[player].has(id)),
    );
    // First run: seed the cursor so historic events don't replay.
    if (lastTimestampRef.current === null) {
      const last = eventLog[eventLog.length - 1];
      lastTimestampRef.current = last ? last.timestamp : -1;
      return;
    }

    // Sandbox Reset intentionally rewinds the deterministic event sequence.
    // Reset the cursor with it so replayable motion scenarios still exercise
    // their first event instead of being mistaken for historic state.
    if (eventLog.length === 0) {
      lastTimestampRef.current = -1;
      return;
    }

    const lastTs = lastTimestampRef.current;
    let maxTs = lastTs;
    const newEvents: GameEvent[] = [];
    for (const ev of eventLog) {
      if (ev.timestamp > lastTs) {
        newEvents.push(ev);
        if (ev.timestamp > maxTs) maxTs = ev.timestamp;
      }
    }

    if (newEvents.length === 0) return;
    lastTimestampRef.current = maxTs;

    const newSpotlight = findLatestSpotlight(newEvents);
    const batchSpotlight = newSpotlight ?? activeSpotlight;
    const timeline = buildEventTimeline(newEvents, {
      reducedMotion: !!reducedMotion,
    });
    // A spotlight from this update shows at its own beat; only the steps from
    // that beat on wait for it to yield. Earlier steps play on their own.
    const spotlightOffsetMs = newSpotlight
      ? (timeline.offsets.get(newSpotlight.timestamp) ?? 0)
      : 0;
    const newTransitions: TimedTransition[] = [];
    const counterIds = counterEventInstanceIds(newEvents);
    const dropped = isDragging || dragCooldownRef.current;
    for (const event of newEvents) {
      // A Counter Event reveals once, on the trash (OPT-1103).
      if (isCounterEventActivation(event, counterIds)) continue;
      const offsetMs = eventOffsetMs(timeline, event);
      const waitsForSpotlight =
        batchSpotlight !== null &&
        (newSpotlight === null || offsetMs >= spotlightOffsetMs);
      const produced = eventToTransitions(
        event,
        bottomPlayerIndex,
        zoneRegistry ?? null,
        waitsForSpotlight ? batchSpotlight : null,
        receivedHands,
        deckLooks,
      );
      for (const produced0 of produced) {
        // A Counter dropped on its target leaves from there, where the drag
        // let go of it, instead of jumping back to the hand (OPT-1103).
        const transition =
          dropped && produced0.counterReveal
            ? counterFromDropTarget(produced0, event, zoneRegistry ?? null)
            : produced0;
        newTransitions.push({
          offsetMs,
          transition:
            waitsForSpotlight &&
            transition.kind === "transform" &&
            transition.waitForSpotlightId === undefined
              ? {
                  ...transition,
                  waitForSpotlightId: batchSpotlight.id,
                }
              : transition,
        });
      }
    }

    // Give each unnamed hand arrival the next hand card that just appeared,
    // in order, so the hand holds that card's slot for the flight and the
    // card lands in it.
    const unclaimed = newHandIds.map((ids) => [...ids]);
    for (const { transition } of newTransitions) {
      if (transition.kind !== undefined) continue;
      if (!transition.toZoneKey.endsWith("-hand")) continue;
      const hand = handIds[transition.playerIndex];
      if (transition.instanceId && hand.has(transition.instanceId)) {
        const at = unclaimed[transition.playerIndex].indexOf(transition.instanceId);
        if (at !== -1) unclaimed[transition.playerIndex].splice(at, 1);
      }
    }
    for (const timed of newTransitions) {
      const { transition } = timed;
      if (transition.kind !== undefined) continue;
      if (!transition.toZoneKey.endsWith("-hand")) continue;
      if (transition.instanceId && handIds[transition.playerIndex].has(transition.instanceId)) {
        continue;
      }
      const claimed = unclaimed[transition.playerIndex].shift();
      if (claimed) timed.transition = { ...transition, instanceId: claimed };
    }

    // A direct drag already supplies the travel visual, so suppress the
    // server-confirmed duplicate during the drag cooldown. Spotlight-owned
    // transforms are different: they must stay queued to reserve their pile
    // arrivals and play after the spotlight yields.
    // A Counter's reveal is not the drag's visual: it always plays.
    const presentableTransitions = dropped
      ? newTransitions.filter(
          ({ transition }) =>
            transition.waitForSpotlightId !== undefined ||
            transition.counterReveal
        )
      : newTransitions;

    if (presentableTransitions.length === 0) return;

    // Each event starts on its beat (OPT-1040). Sibling fan-out inside a beat
    // is already in the offsets (OPT-1054 `cardStagger`); count-N expansions
    // keep their own per-token delay on top. The concurrency cap applies
    // before flips are assigned, and flips are assigned on the final delays,
    // so the card that flips is always shown and each beat's pile top is
    // chosen within that beat (OPT-1054).
    const staggered = assignPileFlips(
      applyTimelineDelays(
        presentableTransitions,
        newSpotlight
          ? {
              id: newSpotlight.id,
              releaseOffsetMs: spotlightOffsetMs + spotlightDwellMs(),
            }
          : null
      ).slice(-MAX_CONCURRENT)
    );

    // Counters played back to back each get their own reveal: a reveal
    // waits for the one before it to settle (OPT-1103).
    const now = Date.now();
    const queued = staggered.map((transition) => {
      if (!transition.counterReveal) return transition;
      const startAt = Math.max(
        now + (transition.delay ?? 0) * 1000,
        revealBusyUntilRef.current,
      );
      revealBusyUntilRef.current =
        startAt + counterRevealLengthMs(!!reducedMotion);
      const delay = (startAt - now) / 1000;
      return delay > 0 ? { ...transition, delay } : transition;
    });

    queueMicrotask(() => {
      setTransitions((prev) => {
        const combined = [...prev, ...queued];
        return combined.slice(-MAX_CONCURRENT);
      });
    });
  }, [
    eventLog,
    bottomPlayerIndex,
    isDragging,
    zoneRegistry,
    activeSpotlight,
    receivedHands,
    reducedMotion,
    deckLooks,
  ]);

  // Auto-expire old transitions
  useEffect(() => {
    if (transitions.length === 0) return;

    const timer = setTimeout(() => {
      const now = Date.now();
      setTransitions((prev) =>
        prev.filter(
          (t) =>
            t.waitForSpotlightId !== undefined ||
            now - t.startedAt <
              motionTime(AUTO_EXPIRE_MS) +
                (t.delay ?? 0) * 1000 +
                (t.counterReveal ? counterRevealExtraMs() : 0)
        )
      );
    }, motionTime(AUTO_EXPIRE_MS));

    return () => clearTimeout(timer);
  }, [transitions]);

  const removeTransition = useCallback((id: string) => {
    setTransitions((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { transitions, removeTransition };
}
