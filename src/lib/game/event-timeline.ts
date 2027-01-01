import type { GameEvent, GameEventType } from "@shared/game-types";
import {
  cardFizzle,
  cardStagger,
  cardTravel,
  counterReveal,
  deckRiffle,
} from "@/lib/motion";
import { flipSeconds } from "@/lib/game/card-motion";
import { motionTime } from "@/lib/animation-speed";
import { isStrikeAnchor, KO_AFTER_LUNGE_MS, LUNGE_MS } from "@/lib/game/battle-fx";
import {
  counterEventInstanceIds,
  eventToSpotlight,
  isCounterEventActivation,
} from "@/lib/game/spotlight";

/**
 * OPT-1040: board effect playback timeline.
 *
 * The worker resolves a whole action at once and sends one update holding the
 * final state plus that action's new event-log entries. Without a timeline the
 * client starts every flight, glow, and spotlight in the same instant, so a
 * play that triggers an On Play K.O. and a draw reads as one blur.
 *
 * `buildEventTimeline` splits one update's new events into ordered beats, one
 * visible effect step each, and gives every event a start offset. Each board
 * visual consumer (flights, glows, spotlight) adds its event's offset, so the
 * steps play one after another with a short pause between them.
 *
 * The function is pure and deterministic: every consumer that sees the same
 * batch of new events computes the same offsets without sharing state.
 */

/** Pause between the end of one beat's main motion and the next beat. */
export const BEAT_GAP_MS = 350;
/** Smallest gap a long chain may be compressed to. */
export const MIN_BEAT_GAP_MS = 120;
/** Spacing between sibling cards drawn together (draw 2, DON!! x2). Other
 *  sibling moves use `siblingStaggerMs` (OPT-1054): 70ms into a pile, 60ms
 *  otherwise. */
export const MULTI_CARD_STAGGER_MS = cardStagger.drawMs;
/** A single action's playback is compressed to stay near this length. */
export const MAX_PLAYBACK_MS = 4000;
/** How long a public card spotlight stays at board center. */
export const SPOTLIGHT_DWELL_MS = 1000;
/** Readable portion of a card glow. The next beat may start while the glow's
 *  tail is still fading out. */
export const PULSE_READ_MS = 400;
/** Readable portion of the Refresh Phase wave (OPT-1058): attached DON!!
 *  slide back and rested cards stand up left to right. The board's own
 *  schedule (`planRefreshWave`) depends on what is rested, which the timeline
 *  does not know, so the next beat may start under the wave's tail. */
export const REFRESH_READ_MS = 400;

// Lengths below read at the player's animation speed (OPT-1126): tokens
// through their getters, the 1× constants above through `motionTime`.
/** The longest card flight (OPT-1130 travel spec: 240–420ms by distance). */
const flightMs = () => cardTravel.maxMs;
/** The shared flip a card plays at its source before it travels. */
const flipMs = () => Math.round(flipSeconds() * 1000);
const fizzleMs = () => Math.round(cardFizzle.transition.duration * 1000);
/** A Counter reveal (OPT-1103): flip, flight, hold on the trash, settle.
 *  The viewer's own Counter does not flip; the beat keeps the longer
 *  opponent's length so both players see the same pacing. */
export function counterRevealMs(): number {
  return flipMs() + flightMs() + counterReveal.holdMs + counterReveal.settleMs;
}
/** The strike (OPT-1174): the attacker's lunge along the arrow, with the
 *  slash and hit burst on the defender inside it. */
export function strikeMs(): number {
  return motionTime(LUNGE_MS);
}
/** The gap after a strike: the K.O. starts this long after the lunge ends,
 *  as in the mock, instead of the usual beat gap. */
export function strikeGapMs(): number {
  return motionTime(KO_AFTER_LUNGE_MS);
}
/** `SPOTLIGHT_DWELL_MS` at the current animation speed. */
export function spotlightDwellMs(): number {
  return motionTime(SPOTLIGHT_DWELL_MS);
}

/** Events that move a card between zones along a flight path. Siblings in the
 *  same beat fan out by `siblingStaggerMs`. */
const TRAVEL_EVENTS: ReadonlySet<GameEventType> = new Set<GameEventType>([
  "CARD_PLAYED",
  "CARD_DRAWN",
  "CARD_RETURNED_TO_HAND",
  "CARD_ADDED_TO_HAND_FROM_LIFE",
  "CARD_RETURNED_TO_DECK",
  "CARD_ADDED_TO_LIFE",
]);

/** Travel events whose card may turn over before it leaves (OPT-1054): a
 *  public card crossing between a face-down zone (deck, the opponent's
 *  hand) and a face-up one. Whether it does depends on the viewer's side,
 *  which the timeline does not know, so a public card on one of these
 *  holds its beat for the flip. Life takes either side, so Life moves are
 *  listed too (OPT-1059), and redacted cards stay sleeved. */
const FLIPPING_TRAVEL_EVENTS: ReadonlySet<GameEventType> =
  new Set<GameEventType>([
    "CARD_PLAYED",
    "CARD_DRAWN",
    "CARD_RETURNED_TO_HAND",
    "CARD_RETURNED_TO_DECK",
    "CARD_ADDED_TO_HAND_FROM_LIFE",
    "CARD_ADDED_TO_LIFE",
  ]);

/** A deck trash (mill) that names its cards travels face-up from the deck
 *  (OPT-1059): one travel beat whose top card flips, `cards.length` wide. */
export function isNamedDeckTrash(event: GameEvent): boolean {
  if (event.type !== "CARD_TRASHED") return false;
  const p = event.payload;
  return (
    !p.cardId &&
    !p.cardInstanceId &&
    !p.newCardInstanceId &&
    (p.cards?.length ?? 0) > 0 &&
    (p.from?.toUpperCase() === "DECK" ||
      (p.from === undefined &&
        (p.reason === "mill" || p.reason === "search_trash")))
  );
}

/** A DON!! move between the DON!! deck and the field (OPT-1057): DON!!
 *  placement, and a DON_DETACHED return to the DON!! deck. The Refresh
 *  Phase DON_DETACHED (`to: "COST_AREA"`, no count) is not one. Every such
 *  move flips: the DON!! deck is face-down and the field face-up. */
export function isDonDeckMove(event: GameEvent): boolean {
  if (event.type === "DON_PLACED_ON_FIELD") return true;
  if (event.type !== "DON_DETACHED") return false;
  const payload = event.payload ?? {};
  return payload.to !== "COST_AREA" && (payload.count ?? 0) > 0;
}

function mayFlip(event: GameEvent): boolean {
  if (isNamedDeckTrash(event) || isDonDeckMove(event)) return true;
  // OPT-1128: the look fan's cards turn over during their flights, in and
  // out, so their beats hold no flip. A trashed card still turns for the
  // viewer who saw its back (OPT-1056).
  if (event.type === "DECK_TOP_LOOKED" || event.type === "CARDS_PLACED_IN_DECK") {
    return false;
  }
  if (isLookTrash(event)) return true;
  if (!FLIPPING_TRAVEL_EVENTS.has(event.type)) return false;
  // Life to hand flips only when the event names the Life side (OPT-1059).
  if (event.type === "CARD_ADDED_TO_HAND_FROM_LIFE" && !event.payload.sourceFace) {
    return false;
  }
  const cardId = (event.payload as { cardId?: string | null }).cardId;
  return !!cardId && cardId !== "hidden";
}

/**
 * Spacing between sibling cards of one beat (OPT-1054 `cardStagger`): draws
 * and DON!! tokens deal 90ms apart, moves into a stacked pile (deck, Life
 * to deck, DON!! back to the DON!! deck) 70ms apart, other travel (plays)
 * 60ms apart.
 */
export function siblingStaggerMs(type: GameEventType): number {
  switch (type) {
    case "CARD_DRAWN":
    case "CARD_RETURNED_TO_HAND":
    case "CARD_ADDED_TO_HAND_FROM_LIFE":
    case "DON_GIVEN_TO_CARD":
    case "DON_PLACED_ON_FIELD":
      return cardStagger.drawMs;
    // DON!! returned to the DON!! deck stack into a pile (OPT-1132).
    case "DON_DETACHED":
    case "CARD_RETURNED_TO_DECK":
    case "LIFE_CARD_TO_DECK":
    case "CARDS_PLACED_IN_DECK":
    case "CARD_ADDED_TO_LIFE":
    case "CARD_TRASHED":
      return cardStagger.pileMs;
    // Cards dealt into the look fan with the prompt (OPT-1128).
    case "DECK_TOP_LOOKED":
      return cardStagger.fanMs;
    default:
      return cardStagger.defaultMs;
  }
}

/** Events that dissolve a card at its source. Siblings resolve together so a
 *  simultaneous K.O. does not read as a sequence. */
const TRANSFORM_EVENTS: ReadonlySet<GameEventType> = new Set<GameEventType>([
  "CARD_KO",
  "CARD_TRASHED",
]);

/** Events that only drive a short glow on a card or zone. */
const PULSE_EVENTS: ReadonlySet<GameEventType> = new Set<GameEventType>([
  "ATTACK_REDIRECTED",
  "COMBAT_VICTORY",
  "DAMAGE_DEALT",
  "EFFECTS_NEGATED",
  "LIFE_SCRIED",
  "POWER_MODIFIED",
  "TRIGGER_ACTIVATED",
  // OPT-1059: a Life card turning over plays the shared flip in place.
  "LIFE_CARD_FACE_CHANGED",
  "LIFE_CARD_TURNED_FACE_UP",
  "LIFE_CARD_TURNED_FACE_DOWN",
]);

/** Events whose fan-out is internal (count tokens from one event). */
const COUNTED_TRAVEL_EVENTS: ReadonlySet<GameEventType> =
  new Set<GameEventType>([
    "DON_GIVEN_TO_CARD",
    "LIFE_CARD_TO_DECK",
    // OPT-1056: the looked-at cards fan out, and the rest go back, one by one.
    "DECK_TOP_LOOKED",
    "CARDS_PLACED_IN_DECK",
  ]);

/** A looked-at card the effect trashes travels from the fan to the trash
 *  (OPT-1056) instead of dissolving. */
function isLookTrash(event: GameEvent): boolean {
  return (
    event.type === "CARD_TRASHED" && event.payload.reason === "search_trash"
  );
}

/** A searched pick revealed to both players rises and shows its face in the
 *  look fan (OPT-1056) for one spotlight dwell, instead of the spotlight. */
export function isLookPickReveal(event: GameEvent): boolean {
  return (
    event.type === "CARDS_REVEALED" &&
    event.payload.source === "search" &&
    event.payload.visibility === "BOTH"
  );
}

export type BeatKind =
  | "reveal"
  | "spotlight"
  | "travel"
  | "transform"
  | "pulse"
  | "shuffle"
  | "refresh"
  | "strike";

/** The Refresh Phase ends with REFRESH → DRAW; its wave plays on that beat. */
export function isRefreshPhaseEnd(event: GameEvent): boolean {
  return event.type === "PHASE_CHANGED" && event.payload?.from === "REFRESH";
}

/**
 * What a board consumer sees for one event. `null` means the event has no
 * event-driven visual of its own: board state (rest, counts, phase) renders it,
 * so it must not hold the following steps back.
 */
export function classifyEventBeat(event: GameEvent): BeatKind | null {
  // OPT-1103: a Counter flips (the opponent's), flies to the trash, lands
  // large and holds there before the next step.
  if (event.type === "COUNTER_USED") return "reveal";
  if (isLookPickReveal(event)) return "spotlight";
  if (isLookTrash(event)) return "travel";
  if (eventToSpotlight(event)) return "spotlight";
  if (isRefreshPhaseEnd(event)) return "refresh";
  if (event.type === "EVENT_ACTIVATED_FROM_HAND") return "transform";
  if (
    TRAVEL_EVENTS.has(event.type) ||
    COUNTED_TRAVEL_EVENTS.has(event.type) ||
    isNamedDeckTrash(event) ||
    isDonDeckMove(event)
  ) {
    return "travel";
  }
  if (TRANSFORM_EVENTS.has(event.type)) return "transform";
  if (PULSE_EVENTS.has(event.type)) return "pulse";
  // OPT-1055: the deck riffles in place; later steps wait for it to square up.
  if (event.type === "DECK_SHUFFLED") return "shuffle";
  return null;
}

function countedFanOut(event: GameEvent): number {
  if (
    event.type === "DON_GIVEN_TO_CARD" ||
    event.type === "LIFE_CARD_TO_DECK" ||
    event.type === "DECK_TOP_LOOKED" ||
    event.type === "CARDS_PLACED_IN_DECK"
  ) {
    return Math.max(1, event.payload.count ?? 1);
  }
  if (event.type === "CARD_TRASHED" && isNamedDeckTrash(event)) {
    return event.payload.cards?.length ?? 1;
  }
  if (isDonDeckMove(event)) {
    return Math.max(1, (event.payload as { count?: number }).count ?? 1);
  }
  return 1;
}

function leadMsFor(kind: BeatKind): number {
  switch (kind) {
    case "reveal":
      return counterRevealMs();
    case "spotlight":
      return spotlightDwellMs();
    case "travel":
      return flightMs();
    case "transform":
      return fizzleMs();
    case "pulse":
      return motionTime(PULSE_READ_MS);
    case "shuffle":
      return deckRiffle.totalMs;
    case "refresh":
      return motionTime(REFRESH_READ_MS);
    case "strike":
      return strikeMs();
  }
}

interface Beat {
  kind: BeatKind;
  type: GameEventType;
  playerIndex: 0 | 1;
  /** Main-motion length, including any sibling stagger inside the beat. */
  leadMs: number;
  /** Per-event offset inside the beat, keyed by event timestamp. */
  members: Array<{ timestamp: number; innerOffsetMs: number }>;
  /** Next travel sibling's inner offset. */
  nextTravelOffsetMs: number;
}

export interface EventTimeline {
  /** Start offset in ms from the update's arrival, keyed by event timestamp.
   *  Every event in the batch has an entry. */
  offsets: ReadonlyMap<number, number>;
  /** When the last beat's main motion ends, in ms from arrival. Prompts and
   *  board input wait for this. */
  durationMs: number;
  /** Number of sequenced steps. */
  beatCount: number;
  /** How long prompts and board input wait, in ms from arrival. Usually
   *  `durationMs`; an update that opens a look fan releases its selection
   *  prompt as the look's beat starts, so the modal, the scrim and the deal
   *  play as one beat (OPT-1128). */
  holdMs: number;
  /** When the battle's strike starts (OPT-1174), in ms from arrival: the
   *  attack connected in this update (a battle K.O., Combat Victory or the
   *  attack's first damage). Null when no strike plays. */
  strikeAtMs: number | null;
}

const EMPTY_TIMELINE: EventTimeline = {
  offsets: new Map(),
  durationMs: 0,
  beatCount: 0,
  holdMs: 0,
  strikeAtMs: null,
};

export interface BuildEventTimelineOptions {
  /** Reduced motion plays every step at once, as before OPT-1040. */
  reducedMotion?: boolean;
}

/**
 * Assign every event in one update batch a start offset. Consecutive events
 * of the same type share a beat (draw 2, a K.O. across both boards); flights
 * and glows also need the same player;
 * events without their own visual inherit the current beat's offset.
 */
export function buildEventTimeline(
  events: readonly GameEvent[],
  options: BuildEventTimelineOptions = {}
): EventTimeline {
  if (events.length === 0) return EMPTY_TIMELINE;

  if (options.reducedMotion) {
    return {
      offsets: new Map(events.map((event) => [event.timestamp, 0])),
      durationMs: 0,
      beatCount: 0,
      holdMs: 0,
      strikeAtMs: null,
    };
  }

  const beats: Beat[] = [];
  // Silent events before the first beat start at 0; later ones ride along
  // with the beat they follow.
  const leading: number[] = [];

  const counterIds = counterEventInstanceIds(events);
  let struck = false;
  for (const event of events) {
    // OPT-1174: the strike plays before the first event that shows the
    // attack connecting, so the K.O. or the Life card waits for the hit.
    if (!struck && isStrikeAnchor(event)) {
      struck = true;
      beats.push({
        kind: "strike",
        type: event.type,
        playerIndex: event.playerIndex,
        leadMs: strikeMs(),
        members: [],
        nextTravelOffsetMs: 0,
      });
    }
    // The attacker's winner glow lands with the lunge's return instead of
    // holding the K.O. back by a beat of its own.
    const strikeBeat = beats.at(-1);
    if (strikeBeat?.kind === "strike" && event.type === "COMBAT_VICTORY") {
      strikeBeat.members.push({
        timestamp: event.timestamp,
        innerOffsetMs: strikeBeat.leadMs,
      });
      continue;
    }
    const kind = isCounterEventActivation(event, counterIds)
      ? null
      : classifyEventBeat(event);
    const current = beats.at(-1);

    if (kind === null) {
      if (current) {
        current.members.push({ timestamp: event.timestamp, innerOffsetMs: 0 });
      } else {
        leading.push(event.timestamp);
      }
      continue;
    }

    const fanOut = countedFanOut(event);
    // One effect's simultaneous K.O. or trash reaches both sides of the board
    // at once, so dissolves join across players. Flights and glows split by
    // player, so each side's draws read as their own step.
    const joinsCurrent =
      current !== undefined &&
      kind !== "spotlight" &&
      kind !== "reveal" &&
      current.kind === kind &&
      current.type === event.type &&
      (kind === "transform" || current.playerIndex === event.playerIndex);

    const staggerMs = siblingStaggerMs(event.type);
    // A card that flips first holds its departure for the flip; siblings
    // under a flipping pile top wait for it too (OPT-1054).
    const flipHoldMs = kind === "travel" && mayFlip(event) ? flipMs() : 0;

    if (joinsCurrent) {
      const innerOffsetMs = kind === "travel" ? current.nextTravelOffsetMs : 0;
      current.members.push({ timestamp: event.timestamp, innerOffsetMs });
      if (kind === "travel") {
        current.nextTravelOffsetMs = innerOffsetMs + fanOut * staggerMs;
        current.leadMs = Math.max(
          current.leadMs,
          innerOffsetMs + (fanOut - 1) * staggerMs + flipHoldMs + flightMs()
        );
      }
      continue;
    }

    beats.push({
      kind,
      type: event.type,
      playerIndex: event.playerIndex,
      leadMs: leadMsFor(kind) + flipHoldMs + (fanOut - 1) * staggerMs,
      members: [{ timestamp: event.timestamp, innerOffsetMs: 0 }],
      nextTravelOffsetMs: fanOut * staggerMs,
    });
  }

  const totalLead = beats.reduce((sum, beat) => sum + beat.leadMs, 0);
  const gapCount = Math.max(0, beats.length - 1);
  const beatGapMs = motionTime(BEAT_GAP_MS);
  const maxPlaybackMs = motionTime(MAX_PLAYBACK_MS);
  let gapMs = beatGapMs;
  if (gapCount > 0 && totalLead + gapCount * beatGapMs > maxPlaybackMs) {
    gapMs = Math.max(
      motionTime(MIN_BEAT_GAP_MS),
      Math.floor((maxPlaybackMs - totalLead) / gapCount)
    );
  }

  const offsets = new Map<number, number>();
  for (const timestamp of leading) offsets.set(timestamp, 0);

  let start = 0;
  let durationMs = 0;
  let lookStartMs: number | null = null;
  let strikeAtMs: number | null = null;
  for (const beat of beats) {
    if (beat.kind === "strike") strikeAtMs = start;
    for (const member of beat.members) {
      offsets.set(member.timestamp, start + member.innerOffsetMs);
    }
    if (beat.type === "DECK_TOP_LOOKED" && lookStartMs === null) {
      lookStartMs = start;
    }
    durationMs = start + beat.leadMs;
    start =
      durationMs + (beat.kind === "strike" ? Math.min(gapMs, strikeGapMs()) : gapMs);
  }

  return {
    offsets,
    durationMs,
    beatCount: beats.length,
    holdMs: lookStartMs ?? (beats.length < 2 ? 0 : durationMs),
    strikeAtMs,
  };
}

/** Offset for one event, 0 when the timeline does not list it. */
export function eventOffsetMs(
  timeline: EventTimeline,
  event: GameEvent
): number {
  return timeline.offsets.get(event.timestamp) ?? 0;
}
