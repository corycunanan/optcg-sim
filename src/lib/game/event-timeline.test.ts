import { describe, expect, it } from "vitest";
import type { GameEvent } from "@shared/game-types";
import { FLIP_SECONDS } from "@/lib/game/card-motion";
import {
  cardFizzle,
  cardStagger,
  cardTravel,
  counterReveal,
  deckRiffle,
} from "@/lib/motion";
import {
  BEAT_GAP_MS,
  counterRevealMs,
  MAX_PLAYBACK_MS,
  MIN_BEAT_GAP_MS,
  MULTI_CARD_STAGGER_MS,
  PULSE_READ_MS,
  REFRESH_READ_MS,
  siblingStaggerMs,
  SPOTLIGHT_DWELL_MS,
  buildEventTimeline,
  classifyEventBeat,
  eventOffsetMs,
} from "./event-timeline";

// A public card's travel beat holds for the flip it may play first, then the
// longest flight (OPT-1054).
const FLIGHT_MS = cardTravel.maxMs;
const FLIP_MS = Math.round(FLIP_SECONDS * 1000);
const TRAVEL_MS = FLIP_MS + FLIGHT_MS;
const FIZZLE_MS = Math.round(cardFizzle.transition.duration * 1000);

let clock = 0;
function at<T extends Omit<GameEvent, "timestamp">>(value: T): GameEvent {
  clock += 1;
  return { ...value, timestamp: clock } as GameEvent;
}

const played = (playerIndex: 0 | 1 = 0) =>
  at({
    type: "CARD_PLAYED",
    playerIndex,
    payload: {
      cardId: "OP01-001",
      cardInstanceId: `c-${clock}`,
      zone: "CHARACTER",
      source: "hand",
    },
  });
const ko = (playerIndex: 0 | 1 = 1) =>
  at({
    type: "CARD_KO",
    playerIndex,
    payload: {
      cardId: "OP01-002",
      cardInstanceId: `k-${clock}`,
      cause: "effect",
      preKO_donCount: 0,
    },
  });
const drawn = (playerIndex: 0 | 1 = 0) =>
  at({
    type: "CARD_DRAWN",
    playerIndex,
    payload: { cardId: "OP01-003" },
  });
const powered = () =>
  at({
    type: "POWER_MODIFIED",
    playerIndex: 0,
    payload: { targetInstanceId: "x", amount: 1000 },
  });
const phase = () =>
  at({
    type: "PHASE_CHANGED",
    playerIndex: 0,
    payload: { from: "MAIN", to: "END" },
  });
const donRested = () =>
  at({ type: "DON_RESTED", playerIndex: 0, payload: { count: 2 } });

describe("classifyEventBeat", () => {
  it("gives state-rendered events no beat of their own", () => {
    expect(classifyEventBeat(phase())).toBeNull();
    expect(classifyEventBeat(donRested())).toBeNull();
  });

  it("classifies flights, dissolves, glows, and spotlights", () => {
    expect(classifyEventBeat(played())).toBe("travel");
    expect(classifyEventBeat(ko())).toBe("transform");
    expect(classifyEventBeat(powered())).toBe("pulse");
    expect(
      classifyEventBeat(
        at({
          type: "EVENT_ACTIVATED_FROM_HAND",
          playerIndex: 0,
          payload: { cardId: "OP01-004", cardInstanceId: "e" },
        })
      )
    ).toBe("spotlight");
  });
});

describe("Refresh Phase beat (OPT-1058)", () => {
  const refreshEnd = () =>
    at({
      type: "PHASE_CHANGED",
      playerIndex: 0,
      payload: { from: "REFRESH", to: "DRAW" },
    });

  it("gives the end of the Refresh Phase its own beat", () => {
    expect(classifyEventBeat(refreshEnd())).toBe("refresh");
  });

  it("plays the draw after the refresh wave's readable portion", () => {
    const refresh = refreshEnd();
    const draw = drawn();
    const timeline = buildEventTimeline([refresh, draw]);
    expect(eventOffsetMs(timeline, refresh)).toBe(0);
    expect(eventOffsetMs(timeline, draw)).toBe(REFRESH_READ_MS + BEAT_GAP_MS);
  });
});

describe("buildEventTimeline", () => {
  it("is empty for no events", () => {
    const timeline = buildEventTimeline([]);
    expect(timeline.offsets.size).toBe(0);
    expect(timeline.durationMs).toBe(0);
  });

  it("plays a play, its On Play K.O., and a draw one after another", () => {
    const events = [donRested(), played(), ko(), drawn()];
    const timeline = buildEventTimeline(events);
    const [rest, play, knockOut, draw] = events.map((event) =>
      eventOffsetMs(timeline, event)
    );

    expect(rest).toBe(0);
    expect(play).toBe(0);
    expect(knockOut).toBe(TRAVEL_MS + BEAT_GAP_MS);
    expect(draw).toBe(knockOut + FIZZLE_MS + BEAT_GAP_MS);
    expect(timeline.durationMs).toBe(draw + TRAVEL_MS);
    expect(timeline.beatCount).toBe(3);
  });

  it("fans sibling draws out inside one beat", () => {
    const events = [drawn(), drawn(), drawn()];
    const timeline = buildEventTimeline(events);

    expect(events.map((event) => eventOffsetMs(timeline, event))).toEqual([
      0,
      MULTI_CARD_STAGGER_MS,
      2 * MULTI_CARD_STAGGER_MS,
    ]);
    expect(timeline.durationMs).toBe(2 * MULTI_CARD_STAGGER_MS + TRAVEL_MS);
  });

  it("resolves a simultaneous K.O. together", () => {
    const events = [ko(), ko()];
    const timeline = buildEventTimeline(events);
    expect(events.map((event) => eventOffsetMs(timeline, event))).toEqual([
      0, 0,
    ]);
  });

  it("dissolves a K.O. across both boards together", () => {
    const events = [ko(0), ko(1), ko(1)];
    const timeline = buildEventTimeline(events);
    expect(events.map((event) => eventOffsetMs(timeline, event))).toEqual([
      0, 0, 0,
    ]);
  });

  it("starts a new flight beat when the player changes", () => {
    const events = [drawn(0), drawn(1)];
    const timeline = buildEventTimeline(events);
    expect(eventOffsetMs(timeline, events[1])).toBe(TRAVEL_MS + BEAT_GAP_MS);
  });

  it("lets state-rendered events ride along with the beat before them", () => {
    const events = [played(), phase(), powered()];
    const timeline = buildEventTimeline(events);
    expect(eventOffsetMs(timeline, events[1])).toBe(0);
    expect(eventOffsetMs(timeline, events[2])).toBe(TRAVEL_MS + BEAT_GAP_MS);
    expect(timeline.durationMs).toBe(
      TRAVEL_MS + BEAT_GAP_MS + PULSE_READ_MS
    );
  });

  it("holds the following step for the spotlight dwell", () => {
    const events = [
      at({
        type: "EVENT_ACTIVATED_FROM_HAND",
        playerIndex: 0,
        payload: { cardId: "OP01-004", cardInstanceId: "e" },
      }),
      ko(),
    ];
    const timeline = buildEventTimeline(events);
    expect(eventOffsetMs(timeline, events[1])).toBe(
      SPOTLIGHT_DWELL_MS + BEAT_GAP_MS
    );
  });

  it("compresses gaps so a long chain stays near the cap", () => {
    const events: GameEvent[] = [];
    for (let i = 0; i < 8; i += 1) {
      events.push(powered(), ko());
    }
    const timeline = buildEventTimeline(events);
    const totalLead = 8 * (PULSE_READ_MS + FIZZLE_MS);
    const gaps = (timeline.durationMs - totalLead) / 15;

    expect(gaps).toBeLessThan(BEAT_GAP_MS);
    expect(gaps).toBeGreaterThanOrEqual(MIN_BEAT_GAP_MS);
    expect(timeline.durationMs).toBeLessThanOrEqual(
      Math.max(MAX_PLAYBACK_MS, totalLead + 15 * MIN_BEAT_GAP_MS)
    );
  });

  it("plays everything at once under reduced motion", () => {
    const events = [played(), ko(), drawn()];
    const timeline = buildEventTimeline(events, { reducedMotion: true });
    expect(events.map((event) => eventOffsetMs(timeline, event))).toEqual([
      0, 0, 0,
    ]);
    expect(timeline.durationMs).toBe(0);
  });

  it("deals draws 90ms apart, pile moves 70ms and plays 60ms (OPT-1054)", () => {
    expect(MULTI_CARD_STAGGER_MS).toBe(cardStagger.drawMs);
    expect(siblingStaggerMs("CARD_DRAWN")).toBe(90);
    expect(siblingStaggerMs("DON_GIVEN_TO_CARD")).toBe(90);
    expect(siblingStaggerMs("CARD_RETURNED_TO_DECK")).toBe(70);
    expect(siblingStaggerMs("LIFE_CARD_TO_DECK")).toBe(70);
    expect(siblingStaggerMs("CARD_PLAYED")).toBe(60);

    const toDeck = () =>
      at({
        type: "CARD_RETURNED_TO_DECK",
        playerIndex: 0,
        payload: { cardId: "OP01-005", cardInstanceId: `r-${clock}` },
      });
    const deckMoves = [toDeck(), toDeck()];
    const pile = buildEventTimeline(deckMoves);
    expect(eventOffsetMs(pile, deckMoves[1])).toBe(70);

    const plays = [played(), played()];
    const field = buildEventTimeline(plays);
    expect(eventOffsetMs(field, plays[1])).toBe(60);
  });

  it("holds a public card's beat for its flip but not a sleeved one (OPT-1054)", () => {
    const hiddenDraw = at({
      type: "CARD_DRAWN",
      playerIndex: 1,
      payload: {},
    });
    expect(buildEventTimeline([hiddenDraw]).durationMs).toBe(FLIGHT_MS);
    expect(buildEventTimeline([drawn()]).durationMs).toBe(TRAVEL_MS);
    const lifeToHand = at({
      type: "CARD_ADDED_TO_HAND_FROM_LIFE",
      playerIndex: 0,
      payload: { cardId: "OP01-006", cardInstanceId: "h-1" },
    });
    // Life to hand without a Life side never flips (OPT-1059 adds sourceFace).
    expect(buildEventTimeline([lifeToHand]).durationMs).toBe(FLIGHT_MS);
  });

  it("gives a deck shuffle its own riffle beat (OPT-1055)", () => {
    const shuffled = (playerIndex: 0 | 1 = 0) =>
      at({ type: "DECK_SHUFFLED", playerIndex, payload: {} });
    expect(classifyEventBeat(shuffled())).toBe("shuffle");

    // A search: the pick travels, then the deck riffles, then the next draw.
    const pick = drawn();
    const shuffle = shuffled();
    const after = played();
    const timeline = buildEventTimeline([pick, shuffle, after]);
    const shuffleStart = TRAVEL_MS + BEAT_GAP_MS;
    expect(eventOffsetMs(timeline, shuffle)).toBe(shuffleStart);
    expect(eventOffsetMs(timeline, after)).toBe(
      shuffleStart + deckRiffle.totalMs + BEAT_GAP_MS
    );

    // Each player's deck riffles as its own step.
    const both = [shuffled(0), shuffled(1)];
    expect(buildEventTimeline(both).beatCount).toBe(2);
  });
});

describe("DON!! deck moves (OPT-1057)", () => {
  it("make DON!! placement and DON!! deck returns a flipping travel beat with one step per DON!!", () => {
    const placed = at({
      type: "DON_PLACED_ON_FIELD",
      playerIndex: 0,
      payload: { count: 2 },
    });
    const returned = at({
      type: "DON_DETACHED",
      playerIndex: 0,
      payload: { count: 2, to: "DON_DECK", fromCostArea: 2 },
    });
    expect(classifyEventBeat(placed)).toBe("travel");
    expect(classifyEventBeat(returned)).toBe("travel");
    expect(siblingStaggerMs("DON_PLACED_ON_FIELD")).toBe(cardStagger.drawMs);
    const timeline = buildEventTimeline([placed, returned]);
    expect(eventOffsetMs(timeline, returned)).toBe(
      TRAVEL_MS + cardStagger.drawMs + BEAT_GAP_MS,
    );
  });

  it("leaves the Refresh Phase return without a beat of its own", () => {
    for (const payload of [{}, { to: "COST_AREA" as const }]) {
      expect(
        classifyEventBeat(at({ type: "DON_DETACHED", playerIndex: 0, payload })),
      ).toBeNull();
    }
  });
});

describe("Life, mill and bounce beats (OPT-1059)", () => {
  const mill = (n: number) =>
    at({
      type: "CARD_TRASHED",
      playerIndex: 0,
      payload: {
        count: n,
        reason: "mill",
        from: "DECK",
        cards: Array.from({ length: n }, (_, i) => ({
          instanceId: `t-${i}`,
          cardId: `OP01-00${i}`,
        })),
      },
    } as Omit<GameEvent, "timestamp">);

  it("plays a named mill as one travel beat that flips its top card", () => {
    const event = mill(3);
    expect(classifyEventBeat(event)).toBe("travel");
    const timeline = buildEventTimeline([event]);
    expect(timeline.durationMs).toBe(
      FLIP_MS + 2 * cardStagger.pileMs + FLIGHT_MS
    );
  });

  it("keeps a count-only mill a dissolve", () => {
    const event = at({
      type: "CARD_TRASHED",
      playerIndex: 0,
      payload: { count: 2, reason: "mill", from: "DECK" },
    } as Omit<GameEvent, "timestamp">);
    expect(classifyEventBeat(event)).toBe("transform");
  });

  it("holds an add-to-Life beat for its flip", () => {
    const event = at({
      type: "CARD_ADDED_TO_LIFE",
      playerIndex: 0,
      payload: {
        cardId: "OP01-010",
        cardInstanceId: "f-1",
        newCardInstanceId: "l-1",
        face: "DOWN",
      },
    } as Omit<GameEvent, "timestamp">);
    expect(classifyEventBeat(event)).toBe("travel");
    expect(buildEventTimeline([event]).durationMs).toBe(TRAVEL_MS);
    expect(siblingStaggerMs("CARD_ADDED_TO_LIFE")).toBe(cardStagger.pileMs);
  });

  it("holds a public Life-to-hand beat for its flip", () => {
    const event = at({
      type: "CARD_ADDED_TO_HAND_FROM_LIFE",
      playerIndex: 0,
      payload: { cardId: "OP01-010", cardInstanceId: "h-1", sourceFace: "DOWN" },
    } as Omit<GameEvent, "timestamp">);
    expect(buildEventTimeline([event]).durationMs).toBe(TRAVEL_MS);
  });

  it("gives a Life card turning over its own beat", () => {
    const turn = at({
      type: "LIFE_CARD_FACE_CHANGED",
      playerIndex: 0,
      payload: { face: "UP" },
    } as Omit<GameEvent, "timestamp">);
    expect(classifyEventBeat(turn)).toBe("pulse");
  });
});

describe("Counter reveal beat (OPT-1103)", () => {
  const counter = (playerIndex: 0 | 1 = 1) =>
    at({
      type: "COUNTER_USED",
      playerIndex,
      payload: { cardId: "OP01-010", counterValue: 1000, counterTargetInstanceId: "leader" },
    });
  const counterEvent = (instanceId: string) =>
    at({
      type: "COUNTER_USED",
      playerIndex: 1,
      payload: { cardId: "OP01-029", cardInstanceId: instanceId, type: "event" },
    });
  const activated = (instanceId: string) =>
    at({
      type: "EVENT_ACTIVATED_FROM_HAND",
      playerIndex: 1,
      payload: { cardId: "OP01-029", cardInstanceId: instanceId, costReducedAmount: 0 },
    });

  it("classifies every Counter as a reveal, not a spotlight or a glow", () => {
    expect(classifyEventBeat(counter())).toBe("reveal");
    expect(classifyEventBeat(counterEvent("e1"))).toBe("reveal");
  });

  it("holds the next step for the flip, flight, hold and settle", () => {
    const events = [counter(), powered()];
    const timeline = buildEventTimeline(events);
    expect(counterRevealMs()).toBe(
      FLIP_MS + FLIGHT_MS + counterReveal.holdMs + counterReveal.settleMs
    );
    expect(eventOffsetMs(timeline, events[1])).toBe(
      counterRevealMs() + BEAT_GAP_MS
    );
  });

  it("gives back-to-back Counters their own beats", () => {
    const events = [counter(), counter()];
    const timeline = buildEventTimeline(events);
    expect(timeline.beatCount).toBe(2);
  });

  it("keeps a Counter Event's activation silent: it reveals once", () => {
    const events = [counterEvent("e2"), activated("e2"), powered()];
    const timeline = buildEventTimeline(events);
    expect(timeline.beatCount).toBe(2);
    expect(eventOffsetMs(timeline, events[1])).toBe(0);
  });
});

describe("strike beat (OPT-1174)", () => {
  const victory = () =>
    at({
      type: "COMBAT_VICTORY",
      playerIndex: 0,
      payload: { cardInstanceId: "attacker", targetInstanceId: "defender" },
    });
  const battleKo = () =>
    at({
      type: "CARD_KO",
      playerIndex: 1,
      payload: {
        cardId: "OP01-002",
        cardInstanceId: "defender",
        cause: "BATTLE",
        preKO_donCount: 0,
      },
    });
  const damage = (first = true) =>
    at({
      type: "DAMAGE_DEALT",
      playerIndex: 0,
      payload: { amount: 1, attackerInstanceId: "attacker", firstDamageOfAttack: first },
    });

  it("plays the strike before a battle K.O., which starts 200ms after the lunge", () => {
    const events = [victory(), battleKo()];
    const timeline = buildEventTimeline(events);
    expect(timeline.strikeAtMs).toBe(0);
    // The winner glow lands with the lunge's return, not as its own beat.
    expect(eventOffsetMs(timeline, events[0])).toBe(700);
    expect(eventOffsetMs(timeline, events[1])).toBe(900);
    expect(timeline.beatCount).toBe(2);
    expect(timeline.holdMs).toBe(900 + FIZZLE_MS);
  });

  it("strikes once for a Leader hit, before the Life card moves", () => {
    const events = [damage(), damage(false)];
    const timeline = buildEventTimeline(events);
    expect(timeline.strikeAtMs).toBe(0);
    expect(eventOffsetMs(timeline, events[0])).toBe(900);
  });

  it("does not strike for effect K.O.s", () => {
    expect(buildEventTimeline([ko()]).strikeAtMs).toBeNull();
  });

  it("plays everything at once under reduced motion", () => {
    const timeline = buildEventTimeline([victory(), battleKo()], {
      reducedMotion: true,
    });
    expect(timeline.strikeAtMs).toBeNull();
    expect(timeline.durationMs).toBe(0);
  });
});
