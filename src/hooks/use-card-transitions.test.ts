import { describe, expect, it } from "vitest";
import type { CardInstance, GameEvent } from "@shared/game-types";
import type { ZonePositionRegistry } from "@/contexts/zone-position-context";
import type { SpotlightPresentation } from "@/lib/game/spotlight";
import { counterReveal } from "@/lib/motion";
import {
  applyTimelineDelays,
  counterFromDropTarget,
  counterRevealLengthMs,
  eventToTransitions,
  receivedHandsByPlayerIndex,
  type CardTransition,
} from "./use-card-transitions";

function mkRegistry(overrides: Partial<ZonePositionRegistry> = {}): ZonePositionRegistry {
  return {
    register: () => {},
    unregister: () => {},
    getRect: () => null,
    registerCard: () => {},
    unregisterCard: () => {},
    getCardZone: () => null,
    ...overrides,
  };
}

function mkTransition(partial: Partial<CardTransition> = {}): CardTransition {
  return {
    id: "t",
    cardId: null,
    instanceId: null,
    fromZoneKey: "p-deck",
    toZoneKey: "p-hand",
    playerIndex: 0,
    startedAt: 0,
    ...partial,
  };
}

function handCard(
  instanceId: string,
  cardId: string,
  owner: 0 | 1,
): CardInstance {
  return {
    instanceId,
    cardId,
    owner,
    controller: owner,
    zone: "HAND",
    attachedDon: [],
  } as unknown as CardInstance;
}

describe("applyTimelineDelays", () => {
  it("leaves a first-beat transition without an added delay", () => {
    const transition = mkTransition({ id: "a" });
    expect(applyTimelineDelays([{ transition, offsetMs: 0 }], null)).toEqual([
      transition,
    ]);
  });

  it("starts each transition on its event's beat", () => {
    const out = applyTimelineDelays(
      [
        { transition: mkTransition({ id: "a" }), offsetMs: 0 },
        { transition: mkTransition({ id: "b" }), offsetMs: 570 },
      ],
      null
    );
    expect(out[0].delay).toBeUndefined();
    expect(out[1].delay).toBeCloseTo(0.57, 5);
  });

  it("keeps a count-N token delay on top of the beat offset", () => {
    const out = applyTimelineDelays(
      [{ transition: mkTransition({ id: "d1", delay: 0.12 }), offsetMs: 500 }],
      null
    );
    expect(out[0].delay).toBeCloseTo(0.62, 5);
  });

  it("counts a spotlight-held transition from the spotlight's release", () => {
    const out = applyTimelineDelays(
      [
        {
          transition: mkTransition({ id: "spot", waitForSpotlightId: "s" }),
          offsetMs: 300,
        },
        {
          transition: mkTransition({ id: "ko", waitForSpotlightId: "s" }),
          offsetMs: 1650,
        },
      ],
      { id: "s", releaseOffsetMs: 1300 }
    );
    expect(out[0].delay).toBeUndefined();
    expect(out[1].delay).toBeCloseTo(0.35, 5);
  });
});

describe("eventToTransitions — DON_GIVEN_TO_CARD", () => {
  const targetId = "p0-char-c1";
  const targetZone = "p-char-1";
  const registry = mkRegistry({
    getCardZone: (id) => (id === targetId ? targetZone : null),
  });

  function donEvent(count: number, include = true): GameEvent {
    return {
      type: "DON_GIVEN_TO_CARD",
      playerIndex: 0,
      timestamp: 1,
      payload: include ? { targetInstanceId: targetId, count } : { count },
    } as unknown as GameEvent;
  }

  it("fans out a count-N event into N don-attach transitions", () => {
    const out = eventToTransitions(donEvent(3), 0, registry);
    expect(out).toHaveLength(3);
    for (const t of out) {
      expect(t.kind).toBe("don-attach");
      expect(t.targetInstanceId).toBe(targetId);
      expect(t.fromZoneKey).toBe("p-don");
      expect(t.toZoneKey).toBe(targetZone);
      expect(t.instanceId).toBeNull();
      expect(t.cardId).toBeNull();
    }
  });

  it("assigns per-token stagger delays inside the expansion", () => {
    const out = eventToTransitions(donEvent(3), 0, registry);
    expect(out[0].delay).toBe(0);
    expect(out[1].delay).toBeCloseTo(0.09, 5);
    expect(out[2].delay).toBeCloseTo(0.18, 5);
  });

  it("uses opponent prefix when the event originated from the other player", () => {
    const registryOpp = mkRegistry({
      getCardZone: (id) => (id === targetId ? "o-char-1" : null),
    });
    const ev = { ...donEvent(1), playerIndex: 1 } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, registryOpp);
    expect(t.fromZoneKey).toBe("o-don");
    expect(t.toZoneKey).toBe("o-char-1");
    expect(t.playerIndex).toBe(1);
  });

  it("returns an empty array when the target card has no registered zone", () => {
    const registryUnknown = mkRegistry({ getCardZone: () => null });
    expect(eventToTransitions(donEvent(2), 0, registryUnknown)).toEqual([]);
  });

  it("returns an empty array when the payload is missing a targetInstanceId", () => {
    expect(eventToTransitions(donEvent(1, false), 0, registry)).toEqual([]);
  });

  it("treats an omitted count as 1 token", () => {
    const ev = {
      type: "DON_GIVEN_TO_CARD",
      playerIndex: 0,
      timestamp: 1,
      payload: { targetInstanceId: targetId },
    } as unknown as GameEvent;
    expect(eventToTransitions(ev, 0, registry)).toHaveLength(1);
  });
});

describe("eventToTransitions — CARD_DRAWN (deck→hand flight)", () => {
  const registry = mkRegistry();

  it("produces a single deck→hand transition", () => {
    const ev = {
      type: "CARD_DRAWN",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardId: "OP01-001", cardInstanceId: "i-1" },
    } as unknown as GameEvent;
    const out = eventToTransitions(ev, 0, registry);
    expect(out).toHaveLength(1);
    expect(out[0].fromZoneKey).toBe("p-deck");
    expect(out[0].toZoneKey).toBe("p-hand");
    expect(out[0].kind).toBeUndefined();
  });

  it("routes the same player to the opposite visual side when the anchor flips", () => {
    const ev = {
      type: "CARD_DRAWN",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardId: "OP01-001", cardInstanceId: "i-1" },
    } as unknown as GameEvent;

    const anchoredAtPlayer0 = eventToTransitions(ev, 0, registry)[0];
    const anchoredAtPlayer1 = eventToTransitions(ev, 1, registry)[0];

    expect(anchoredAtPlayer0).toMatchObject({
      fromZoneKey: "p-deck",
      toZoneKey: "p-hand",
    });
    expect(anchoredAtPlayer1).toMatchObject({
      fromZoneKey: "o-deck",
      toZoneKey: "o-hand",
    });
  });

  it.each([0, 1] as const)(
    "uses player %i's received visible hand identity for draw art",
    (playerIndex) => {
      const instanceId = `p${playerIndex}-drawn`;
      const ev = {
        type: "CARD_DRAWN",
        playerIndex,
        timestamp: 1,
        payload: { cardId: "hidden", cardInstanceId: instanceId },
      } as unknown as GameEvent;
      const hands: [CardInstance[], CardInstance[]] = [[], []];
      hands[playerIndex] = [handCard(instanceId, `OP0${playerIndex + 1}-001`, playerIndex)];

      const [transition] = eventToTransitions(ev, 0, registry, null, hands);

      expect(transition.cardId).toBe(`OP0${playerIndex + 1}-001`);
      expect(transition.toZoneKey).toBe(
        playerIndex === 0 ? "p-hand" : "o-hand",
      );
    },
  );

  it("keeps a received hidden draw face-down defensively", () => {
    const ev = {
      type: "CARD_DRAWN",
      playerIndex: 1,
      timestamp: 1,
      payload: { cardId: "OP02-001", cardInstanceId: "p1-drawn" },
    } as unknown as GameEvent;
    const hands: [CardInstance[], CardInstance[]] = [
      [],
      [handCard("p1-drawn", "hidden", 1)],
    ];

    const [transition] = eventToTransitions(ev, 0, registry, null, hands);

    expect(transition.cardId).toBe("hidden");
  });

  it("uses the sole visible received card when a redacted draw omits its instance id", () => {
    const ev = {
      type: "CARD_DRAWN",
      playerIndex: 1,
      timestamp: 1,
      payload: { cardId: "hidden" },
    } as unknown as GameEvent;
    const hands: [CardInstance[], CardInstance[]] = [
      [],
      [handCard("p1-visible-draw", "OP02-002", 1)],
    ];

    const [transition] = eventToTransitions(ev, 0, registry, null, hands);

    expect(transition.cardId).toBe("OP02-002");
  });

  it("degrades face-down when a revealed draw instance is absent from received state", () => {
    const ev = {
      type: "CARD_DRAWN",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cardId: "OP02-003",
        cardInstanceId: "event-only-instance",
      },
    } as unknown as GameEvent;
    const hands: [CardInstance[], CardInstance[]] = [
      [],
      [handCard("received-hidden-instance", "hidden", 1)],
    ];

    const [transition] = eventToTransitions(ev, 0, registry, null, hands);

    expect(transition.cardId).toBeNull();
  });
});

describe("receivedHandsByPlayerIndex", () => {
  const player0Hand = [handCard("p0-hand", "OP01-001", 0)];
  const player1Hand = [handCard("p1-hand", "OP02-001", 1)];

  it.each([0, 1] as const)(
    "maps visual hands back to engine player indexes with player %i on bottom",
    (bottomPlayerIndex) => {
      const bottomHand = bottomPlayerIndex === 0 ? player0Hand : player1Hand;
      const topHand = bottomPlayerIndex === 0 ? player1Hand : player0Hand;

      const receivedHands = receivedHandsByPlayerIndex(
        bottomHand,
        topHand,
        bottomPlayerIndex,
      );

      expect(receivedHands[0]).toBe(player0Hand);
      expect(receivedHands[1]).toBe(player1Hand);
    },
  );
});

describe("eventToTransitions — travel vs transform", () => {
  it("classifies Character play as travel and Event activation as transform", () => {
    const character = {
      type: "CARD_PLAYED",
      playerIndex: 0,
      timestamp: 1,
      payload: {
        cardId: "OP01-001",
        cardInstanceId: "char-new",
        zone: "CHARACTER",
        source: "FROM_HAND",
      },
    } as unknown as GameEvent;
    const event = {
      type: "EVENT_ACTIVATED_FROM_HAND",
      playerIndex: 0,
      timestamp: 2,
      payload: {
        cardId: "OP01-030",
        cardInstanceId: "event-trash-new",
      },
    } as unknown as GameEvent;

    expect(
      eventToTransitions(character, 0, mkRegistry())[0].kind
    ).toBeUndefined();
    const [transform] = eventToTransitions(event, 0, mkRegistry());
    expect(transform.kind).toBe("transform");
    expect(transform.fromZoneKey).toBe("p-hand");
    expect(transform.toZoneKey).toBe("p-trash");
  });

  it("dissolves a KO at its remembered source and tracks the destination instance", () => {
    const registry = mkRegistry({
      getCardZone: (id) => (id === "char-old" ? "o-char-4" : null),
    });
    const event = {
      type: "CARD_KO",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cardId: "OP02-087",
        cardInstanceId: "char-old",
        newCardInstanceId: "trash-new",
        cause: "EFFECT",
        preKO_donCount: 0,
      },
    } as unknown as GameEvent;

    const [transform] = eventToTransitions(event, 0, registry);
    expect(transform.kind).toBe("transform");
    expect(transform.fromZoneKey).toBe("o-char-4");
    expect(transform.toZoneKey).toBe("o-trash");
    expect(transform.instanceId).toBe("trash-new");
  });

  it("holds a public Event transform at its spotlight anchor until dismissal", () => {
    const spotlight = {
      id: "EVENT-0-10",
      kind: "EVENT",
      playerIndex: 0,
      timestamp: 10,
      cards: [{ cardId: "OP01-030", instanceId: "event-new" }],
      source: "hand",
    } satisfies SpotlightPresentation;
    const event = {
      type: "EVENT_ACTIVATED_FROM_HAND",
      playerIndex: 0,
      timestamp: 10,
      payload: {
        cardId: "OP01-030",
        cardInstanceId: "event-new",
      },
    } as unknown as GameEvent;

    const [transform] = eventToTransitions(event, 0, mkRegistry(), spotlight);
    expect(transform.fromZoneKey).toBe("spotlight-EVENT-0-10-event-new");
    expect(transform.waitForSpotlightId).toBe(spotlight.id);
    expect(transform.spotlightSourceSize).toBe("preview");
  });
});

describe("eventToTransitions — CARD_RETURNED_TO_DECK (OPT-121)", () => {
  const instanceId = "i-7";
  const registry = mkRegistry({
    getCardZone: (id) => (id === instanceId ? "p-char-1" : null),
  });

  it("flies from the registered card zone to the owner's deck", () => {
    const ev = {
      type: "CARD_RETURNED_TO_DECK",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardInstanceId: instanceId, cardId: "OP01-001", position: "TOP" },
    } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, registry);
    expect(t.fromZoneKey).toBe("p-char-1");
    expect(t.toZoneKey).toBe("p-deck");
    expect(t.cardId).toBe("OP01-001");
    expect(t.instanceId).toBe(instanceId);
    expect(t.kind).toBeUndefined();
  });

  it("falls back to a character slot when the source zone isn't registered", () => {
    const ev = {
      type: "CARD_RETURNED_TO_DECK",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardInstanceId: "unknown", cardId: "OP01-002" },
    } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, mkRegistry());
    expect(t.fromZoneKey).toBe("p-char-2");
    expect(t.toZoneKey).toBe("p-deck");
  });

  it("uses opponent prefix when the event originated from the other player", () => {
    const oppRegistry = mkRegistry({
      getCardZone: (id) => (id === instanceId ? "o-leader" : null),
    });
    const ev = {
      type: "CARD_RETURNED_TO_DECK",
      playerIndex: 1,
      timestamp: 1,
      payload: { cardInstanceId: instanceId, cardId: "OP01-003" },
    } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, oppRegistry);
    expect(t.fromZoneKey).toBe("o-leader");
    expect(t.toZoneKey).toBe("o-deck");
    expect(t.playerIndex).toBe(1);
  });
});

describe("eventToTransitions — LIFE_CARD_TO_DECK (OPT-121)", () => {
  it("fans out a count-N event into N face-down life→deck flights", () => {
    const ev = {
      type: "LIFE_CARD_TO_DECK",
      playerIndex: 0,
      timestamp: 1,
      payload: { count: 2 },
    } as unknown as GameEvent;
    const out = eventToTransitions(ev, 0, mkRegistry());
    expect(out).toHaveLength(2);
    for (const t of out) {
      expect(t.fromZoneKey).toBe("p-life");
      expect(t.toZoneKey).toBe("p-deck");
      expect(t.cardId).toBeNull();
      expect(t.instanceId).toBeNull();
      expect(t.kind).toBeUndefined();
    }
    expect(out[0].delay).toBe(0);
    expect(out[1].delay).toBeCloseTo(0.07, 5);
  });

  it("treats an omitted count as 1 token and uses opponent prefix when needed", () => {
    const ev = {
      type: "LIFE_CARD_TO_DECK",
      playerIndex: 1,
      timestamp: 1,
      payload: { count: 0 },
    } as unknown as GameEvent;
    const out = eventToTransitions(ev, 0, mkRegistry());
    expect(out).toHaveLength(1);
    expect(out[0].fromZoneKey).toBe("o-life");
    expect(out[0].toZoneKey).toBe("o-deck");
    expect(out[0].playerIndex).toBe(1);
  });
});

describe("eventToTransitions — life-source CARD_TRASHED (OPT-121)", () => {
  function lifeTrashEvent(reason: string, count = 1): GameEvent {
    return {
      type: "CARD_TRASHED",
      playerIndex: 0,
      timestamp: 1,
      payload: { count, reason },
    } as unknown as GameEvent;
  }

  it("life_trash becomes one face-down batch transform with an aggregated arrival", () => {
    const out = eventToTransitions(
      lifeTrashEvent("life_trash", 2),
      0,
      mkRegistry()
    );
    expect(out).toHaveLength(1);
    expect(out[0].fromZoneKey).toBe("p-life");
    expect(out[0].toZoneKey).toBe("p-trash");
    expect(out[0].cardId).toBeNull();
    expect(out[0].instanceId).toBeNull();
    expect(out[0].kind).toBe("transform");
    expect(out[0].arrivalCount).toBe(2);
  });

  it("face_up_life uses the same life→trash route", () => {
    const out = eventToTransitions(lifeTrashEvent("face_up_life", 1), 0, mkRegistry());
    expect(out).toHaveLength(1);
    expect(out[0].fromZoneKey).toBe("p-life");
    expect(out[0].toZoneKey).toBe("p-trash");
  });

  it("routes a count-only mill through a deck-source batch transform", () => {
    const out = eventToTransitions(lifeTrashEvent("mill", 3), 0, mkRegistry());
    expect(out).toHaveLength(1);
    expect(out[0].fromZoneKey).toBe("p-deck");
    expect(out[0].kind).toBe("transform");
    expect(out[0].arrivalCount).toBe(3);
  });
});

describe("eventToTransitions — CARD_TRASHED life→trash routing (singular path)", () => {
  const registry = mkRegistry();

  function trashEvent(
    payload: Record<string, unknown>,
    playerIndex: 0 | 1 = 0,
  ): GameEvent {
    return {
      type: "CARD_TRASHED",
      playerIndex,
      timestamp: 1,
      payload,
    } as unknown as GameEvent;
  }

  it("routes from the life zone when payload.from is LIFE", () => {
    const out = eventToTransitions(
      trashEvent({ cardInstanceId: "p0-life-1", from: "LIFE", reason: "x" }),
      0,
      registry,
    );
    expect(out).toHaveLength(1);
    expect(out[0].fromZoneKey).toBe("p-life");
    expect(out[0].toZoneKey).toBe("p-trash");
    expect(out[0].cardId).toBeNull();
  });

  it("routes from the life zone when reason is face_up_life (engine shape)", () => {
    const out = eventToTransitions(
      trashEvent({ cardInstanceId: "p0-life-1", reason: "face_up_life" }),
      0,
      registry,
    );
    expect(out[0].fromZoneKey).toBe("p-life");
  });

  it("routes from the life zone when reason is life_trash", () => {
    const out = eventToTransitions(
      trashEvent({ cardInstanceId: "p0-life-1", reason: "life_trash" }),
      0,
      registry,
    );
    expect(out[0].fromZoneKey).toBe("p-life");
  });

  it("uses opponent prefix when the event originated from the other player", () => {
    const out = eventToTransitions(
      trashEvent(
        { cardInstanceId: "p1-life-1", from: "LIFE", reason: "face_up_life" },
        1,
      ),
      0,
      registry,
    );
    expect(out[0].fromZoneKey).toBe("o-life");
    expect(out[0].toZoneKey).toBe("o-trash");
  });

  it("falls back to hand for legacy effect trash without an explicit source", () => {
    const out = eventToTransitions(
      trashEvent({ cardInstanceId: "x", reason: "EFFECT" }),
      0,
      registry,
    );
    expect(out[0].fromZoneKey).toBe("p-hand");
  });

  it("keeps instance-bearing count payloads on the registered per-card path", () => {
    const sourceInstanceId = "stage-old";
    const out = eventToTransitions(
      trashEvent({
        cardInstanceId: sourceInstanceId,
        newCardInstanceId: "trash-new",
        count: 1,
        reason: "stage_replaced",
      }),
      0,
      mkRegistry({
        getCardZone: (instanceId) =>
          instanceId === sourceInstanceId ? "p-stage" : null,
      }),
    );

    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      cardId: null,
      instanceId: "trash-new",
      fromZoneKey: "p-stage",
      toZoneKey: "p-trash",
      kind: "transform",
    });
    expect(out[0].arrivalCount).toBeUndefined();
  });
});

it.each([0, 1] as const)(
  "preserves rested arrival for player %s",
  (playerIndex) => {
    for (const playedRested of [true, false]) {
      const event: GameEvent = {
        type: "CARD_PLAYED",
        playerIndex,
        timestamp: 1,
        payload: {
          cardId: "OP09-023",
          cardInstanceId: "adio",
          zone: "CHARACTER",
          source: "BY_EFFECT",
          playedRested,
        },
      };
      const [transition] = eventToTransitions(
        event,
        0,
        mkRegistry({
          getCardZone: () => (playerIndex === 0 ? "p-char-1" : "o-char-1"),
        })
      );
      expect(transition.playedRested).toBe(playedRested);
      expect(transition.playerIndex).toBe(playerIndex);
      expect(transition.toZoneKey).toBe(
        playerIndex === 0 ? "p-char-1" : "o-char-1"
      );
    }
  }
);

describe("eventToTransitions — card sides (OPT-1054)", () => {
  const registry = mkRegistry({
    getCardZone: (id) => (id === "field-1" ? "p-char-3" : null),
  });

  it("stamps a draw as leaving the face-down deck for the face-up hand", () => {
    const ev = {
      type: "CARD_DRAWN",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardId: "OP01-001", cardInstanceId: "i-1" },
    } as unknown as GameEvent;
    const receivedHands = receivedHandsByPlayerIndex(
      [handCard("i-1", "OP01-001", 0)],
      [],
      0,
    );
    const [t] = eventToTransitions(ev, 0, registry, null, receivedHands);
    expect(t.sourceFaceDown).toBe(true);
    expect(t.destinationFaceDown).toBe(false);
  });

  it("treats a fully redacted hand as face-down wherever it sits", () => {
    const ev = {
      type: "CARD_PLAYED",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cardId: "OP01-010",
        cardInstanceId: "opp-hand-2",
        zone: "CHARACTER",
        source: "HAND",
      },
    } as unknown as GameEvent;
    const receivedHands = receivedHandsByPlayerIndex(
      [],
      [handCard("opp-hand-1", "hidden", 1)],
      0,
    );
    const [t] = eventToTransitions(ev, 0, registry, null, receivedHands);
    expect(t.fromZoneKey).toBe("o-hand");
    expect(t.sourceFaceDown).toBe(true);
    expect(t.destinationFaceDown).toBe(false);
  });

  it("falls back to the board side for a hand it cannot see (top = face-down)", () => {
    const ev = {
      type: "CARD_PLAYED",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cardId: "OP01-010",
        cardInstanceId: "opp-hand-2",
        zone: "CHARACTER",
        source: "HAND",
      },
    } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, registry);
    expect(t.sourceFaceDown).toBe(true);
  });

  it("sends a field card back to the deck face-down", () => {
    const ev = {
      type: "CARD_RETURNED_TO_DECK",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardId: "OP01-010", cardInstanceId: "field-1" },
    } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, registry);
    expect(t.fromZoneKey).toBe("p-char-3");
    expect(t.sourceFaceDown).toBe(false);
    expect(t.destinationFaceDown).toBe(true);
  });

  it("reads a Life card's side from the event's sourceFace", () => {
    const lifeRegistry = mkRegistry({
      getCardZone: (id) => (id === "life-1" ? "p-life" : null),
    });
    const ev = (sourceFace: "UP" | "DOWN") =>
      ({
        type: "CARD_RETURNED_TO_DECK",
        playerIndex: 0,
        timestamp: 1,
        payload: { cardId: "OP01-010", cardInstanceId: "life-1", sourceFace },
      }) as unknown as GameEvent;
    expect(eventToTransitions(ev("UP"), 0, lifeRegistry)[0].sourceFaceDown).toBe(false);
    expect(eventToTransitions(ev("DOWN"), 0, lifeRegistry)[0].sourceFaceDown).toBe(true);
  });
});

describe("eventToTransitions — Life, mill and bounce moves (OPT-1059)", () => {
  const registry = mkRegistry({
    getCardZone: (id) =>
      id === "field-1" ? "p-char-1" : id === "opp-field-1" ? "o-char-4" : null,
  });

  it("flips a face-down Life card on its way to the owner's hand", () => {
    const ev = {
      type: "CARD_ADDED_TO_HAND_FROM_LIFE",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardId: "OP01-001", cardInstanceId: "h-9", sourceFace: "DOWN" },
    } as unknown as GameEvent;
    const hands = receivedHandsByPlayerIndex([handCard("h-9", "OP01-001", 0)], [], 0);
    const [t] = eventToTransitions(ev, 0, registry, null, hands);
    expect(t.fromZoneKey).toBe("p-life");
    expect(t.sourceFaceDown).toBe(true);
    expect(t.destinationFaceDown).toBe(false);
  });

  it("moves a face-up Life card to hand without a flip", () => {
    const ev = {
      type: "CARD_ADDED_TO_HAND_FROM_LIFE",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardId: "OP01-001", cardInstanceId: "h-9", sourceFace: "UP" },
    } as unknown as GameEvent;
    const hands = receivedHandsByPlayerIndex([handCard("h-9", "OP01-001", 0)], [], 0);
    const [t] = eventToTransitions(ev, 0, registry, null, hands);
    expect(t.sourceFaceDown).toBe(false);
    expect(t.destinationFaceDown).toBe(false);
  });

  it("plans no flip for a Life-to-hand event without a face", () => {
    const ev = {
      type: "CARD_ADDED_TO_HAND_FROM_LIFE",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardId: "OP01-001", cardInstanceId: "h-9" },
    } as unknown as GameEvent;
    const hands = receivedHandsByPlayerIndex([handCard("h-9", "OP01-001", 0)], [], 0);
    const [t] = eventToTransitions(ev, 0, registry, null, hands);
    expect(t.sourceFaceDown).toBe(t.destinationFaceDown);
  });

  it("sends a field card to the top of Life on the side the event names", () => {
    const ev = (face: "UP" | "DOWN") =>
      ({
        type: "CARD_ADDED_TO_LIFE",
        playerIndex: 0,
        timestamp: 1,
        payload: {
          cardId: "OP01-010",
          cardInstanceId: "field-1",
          newCardInstanceId: "life-7",
          sourceZone: "CHARACTER",
          face,
        },
      }) as unknown as GameEvent;
    const [down] = eventToTransitions(ev("DOWN"), 0, registry);
    expect(down).toMatchObject({
      fromZoneKey: "p-char-1",
      toZoneKey: "p-life",
      cardId: "OP01-010",
      instanceId: "life-7",
      sourceFaceDown: false,
      destinationFaceDown: true,
    });
    expect(down.kind).toBeUndefined();
    const [up] = eventToTransitions(ev("UP"), 0, registry);
    expect(up.destinationFaceDown).toBe(false);
  });

  it("falls back to the provenance zone when the source card is unknown", () => {
    const ev = {
      type: "CARD_ADDED_TO_LIFE",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cardId: "hidden",
        cardInstanceId: "hidden",
        newCardInstanceId: "hidden",
        sourceZone: "DECK",
        face: "DOWN",
      },
    } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, registry);
    expect(t.fromZoneKey).toBe("o-deck");
    expect(t.toZoneKey).toBe("o-life");
  });

  it("deals a named mill face-up from the deck, 70ms apart", () => {
    const ev = {
      type: "CARD_TRASHED",
      playerIndex: 0,
      timestamp: 1,
      payload: {
        count: 3,
        reason: "mill",
        from: "DECK",
        cards: [
          { instanceId: "t-1", cardId: "OP01-001" },
          { instanceId: "t-2", cardId: "OP01-002" },
          { instanceId: "t-3", cardId: "OP01-003" },
        ],
      },
    } as unknown as GameEvent;
    const out = eventToTransitions(ev, 0, registry);
    expect(out).toHaveLength(3);
    expect(out.map((t) => t.cardId)).toEqual(["OP01-001", "OP01-002", "OP01-003"]);
    for (const t of out) {
      expect(t).toMatchObject({
        fromZoneKey: "p-deck",
        toZoneKey: "p-trash",
        sourceFaceDown: true,
        destinationFaceDown: false,
      });
      expect(t.kind).toBeUndefined();
    }
    expect(out.map((t) => t.delay)).toEqual([0, 0.07, 0.14]);
  });

  it("keeps the count-only mill fizzle for events without cards", () => {
    const ev = {
      type: "CARD_TRASHED",
      playerIndex: 0,
      timestamp: 1,
      payload: { count: 2, reason: "mill", from: "DECK" },
    } as unknown as GameEvent;
    const out = eventToTransitions(ev, 0, registry);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "transform", arrivalCount: 2 });
  });

  it("flips a bounced Character face-down before it flies to a hidden hand", () => {
    const ev = {
      type: "CARD_RETURNED_TO_HAND",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cardId: "OP02-020",
        cardInstanceId: "opp-field-1",
        newCardInstanceId: "hidden",
        sourceZone: "CHARACTER",
      },
    } as unknown as GameEvent;
    const hands = receivedHandsByPlayerIndex(
      [],
      [handCard("hidden-1-hand-0", "hidden", 1), handCard("hidden-1-hand-1", "hidden", 1)],
      0,
    );
    const [t] = eventToTransitions(ev, 0, registry, null, hands);
    expect(t).toMatchObject({
      fromZoneKey: "o-char-4",
      toZoneKey: "o-hand",
      cardId: "OP02-020",
      sourceFaceDown: false,
      destinationFaceDown: true,
    });
  });

  it("still hides a hand-bound card that left a hidden zone", () => {
    const ev = {
      type: "CARD_ADDED_TO_HAND_FROM_LIFE",
      playerIndex: 1,
      timestamp: 1,
      payload: { cardId: "OP02-020", cardInstanceId: "x", sourceFace: "UP" },
    } as unknown as GameEvent;
    const hands = receivedHandsByPlayerIndex(
      [],
      [handCard("hidden-1-hand-0", "hidden", 1), handCard("hidden-1-hand-1", "hidden", 1)],
      0,
    );
    const [t] = eventToTransitions(ev, 0, registry, null, hands);
    expect(t.cardId).toBeNull();
  });

  it("flies a card picked from the trash from where the pick showed it (OPT-1097)", () => {
    const pickRegistry = mkRegistry({
      getCardZone: (id) => (id === "trash-7" ? "pick/trash-7" : null),
    });
    const ev = {
      type: "CARD_RETURNED_TO_HAND",
      playerIndex: 0,
      timestamp: 1,
      payload: { cardId: "OP02-020", cardInstanceId: "trash-7", source: "TRASH" },
    } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, pickRegistry);
    expect(t.fromZoneKey).toBe("pick/trash-7");
    const [plain] = eventToTransitions(ev, 0, mkRegistry());
    expect(plain.fromZoneKey).toBe("p-trash");
  });

  it("uses the provenance zone for a bounce whose source id is unknown", () => {
    const ev = {
      type: "CARD_RETURNED_TO_HAND",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cardId: "OP02-020",
        cardInstanceId: "gone",
        sourceZone: "STAGE",
      },
    } as unknown as GameEvent;
    const [t] = eventToTransitions(ev, 0, registry);
    expect(t.fromZoneKey).toBe("o-stage");
  });
});

describe("eventToTransitions — Counter reveal (OPT-1103)", () => {
  const characterCounter = {
    type: "COUNTER_USED",
    playerIndex: 1,
    timestamp: 1,
    payload: { cardId: "OP01-010", counterValue: 1000, counterTargetInstanceId: "char-a" },
  } as unknown as GameEvent;
  const eventCounter = {
    type: "COUNTER_USED",
    playerIndex: 0,
    timestamp: 2,
    payload: { cardId: "OP01-029", cardInstanceId: "e-1", type: "event" },
  } as unknown as GameEvent;

  it("flies a Character Counter from the hand to its owner's trash", () => {
    const [transition] = eventToTransitions(characterCounter, 0, mkRegistry());
    expect(transition).toMatchObject({
      cardId: "OP01-010",
      fromZoneKey: "o-hand",
      toZoneKey: "o-trash",
      counterReveal: true,
    });
    expect(transition.kind).toBeUndefined();
    // The opponent's hand is face-down: the card flips before it flies.
    expect(transition.sourceFaceDown).toBe(true);
    expect(transition.destinationFaceDown).toBe(false);
  });

  it("flies a Counter Event to the trash instead of dissolving it", () => {
    const [transition] = eventToTransitions(eventCounter, 0, mkRegistry());
    expect(transition).toMatchObject({
      fromZoneKey: "p-hand",
      toZoneKey: "p-trash",
      instanceId: "e-1",
      counterReveal: true,
    });
    expect(transition.kind).toBeUndefined();
    expect(transition.waitForSpotlightId).toBeUndefined();
  });

  it("starts a dropped Counter from the card it was dropped on", () => {
    const [transition] = eventToTransitions(characterCounter, 0, mkRegistry());
    const registry = mkRegistry({
      getCardZone: (id: string) => (id === "char-a" ? "o-char-2" : null),
    });
    expect(
      counterFromDropTarget(transition, characterCounter, registry).fromZoneKey
    ).toBe("o-char-2");
    expect(
      counterFromDropTarget(transition, eventCounter, registry).fromZoneKey
    ).toBe("o-hand");
  });

  it("times a reveal as flip, flight, hold and settle", () => {
    expect(counterRevealLengthMs(true)).toBe(
      counterReveal.holdMs + counterReveal.settleMs
    );
    expect(counterRevealLengthMs(false)).toBeGreaterThan(
      counterRevealLengthMs(true)
    );
  });
});
