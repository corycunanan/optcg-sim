import { describe, expect, it } from "vitest";
import type { CardInstance, GameState } from "@shared/game-types";
import {
  isMulliganPrompt,
  isRedrawnHand,
  mulliganViewOf,
  planMulliganMove,
} from "./mulligan-motion";

const MULLIGAN = {
  promptType: "PLAYER_CHOICE" as const,
  choices: [
    { id: "KEEP", label: "Keep" },
    { id: "REDRAW", label: "Redraw" },
  ],
  effectDescription: "PREGAME_MULLIGAN",
  source: "PREGAME" as const,
};

function pregame(
  phase: NonNullable<GameState["pregame"]>["phase"],
  mulliganDecisions: [boolean | null, boolean | null] = [null, null]
): GameState["pregame"] {
  return {
    phase,
    priorityRolls: null,
    priorityDeciderIndex: null,
    firstPlayerIndex: 0,
    mulliganDecisions,
    startOfGameEffectsResolved: [false, false],
  };
}

function card(instanceId: string): CardInstance {
  return {
    instanceId,
    cardId: "OP01-001",
    zone: "HAND",
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: 0,
    owner: 0,
  };
}

describe("mulliganViewOf", () => {
  it("asks the player who holds the mulligan prompt", () => {
    expect(
      mulliganViewOf({
        pregame: pregame("MULLIGAN_DECISIONS"),
        activePrompt: MULLIGAN,
        myIndex: 0,
      })
    ).toEqual({ kind: "decide" });
  });

  it("shows the waiting view, noting whether the viewer still has to decide", () => {
    expect(
      mulliganViewOf({
        pregame: pregame("MULLIGAN_DECISIONS", [null, null]),
        activePrompt: null,
        myIndex: 1,
      })
    ).toEqual({ kind: "waiting", viewerDecided: false });
    expect(
      mulliganViewOf({
        pregame: pregame("MULLIGAN_DECISIONS", [true, null]),
        activePrompt: null,
        myIndex: 0,
      })
    ).toEqual({ kind: "waiting", viewerDecided: true });
  });

  it("is null outside the mulligan phase and for spectators", () => {
    expect(
      mulliganViewOf({
        pregame: pregame("PRIORITY_CHOICE"),
        activePrompt: null,
        myIndex: 0,
      })
    ).toBeNull();
    expect(
      mulliganViewOf({ pregame: null, activePrompt: null, myIndex: 0 })
    ).toBeNull();
    expect(
      mulliganViewOf({
        pregame: pregame("MULLIGAN_DECISIONS"),
        activePrompt: MULLIGAN,
        myIndex: null,
      })
    ).toBeNull();
  });

  it("recognises only the pregame mulligan prompt", () => {
    expect(isMulliganPrompt(MULLIGAN)).toBe(true);
    expect(
      isMulliganPrompt({ ...MULLIGAN, effectDescription: "PREGAME_FIRST_OR_SECOND" })
    ).toBe(false);
    expect(isMulliganPrompt({ ...MULLIGAN, source: "EFFECT" })).toBe(false);
  });
});

describe("isRedrawnHand", () => {
  it("is true only for a non-empty hand with no returned instance id", () => {
    const old = [card("a"), card("b")];
    expect(isRedrawnHand(old, [card("c"), card("d")])).toBe(true);
    expect(isRedrawnHand(old, [card("a"), card("d")])).toBe(false);
    expect(isRedrawnHand(old, [])).toBe(false);
  });
});

describe("planMulliganMove", () => {
  const fan = [0, 1, 2].map((i) => ({ x: i * 130, y: 0, rotate: 0, scale: 1 }));
  const deck = fan.map(() => ({ x: 600, y: 300, rotate: 0, scale: 0.7 }));

  it("staggers the cards left to right and turns each over as it departs", () => {
    const plan = planMulliganMove({
      from: deck,
      to: fan,
      staggerMs: 45,
      faceDownFrom: true,
      faceDownTo: false,
    });
    expect(plan.flights.map((f) => f.departAtMs)).toEqual([0, 45, 90]);
    expect(plan.flights.map((f) => f.flipAtMs)).toEqual([0, 45, 90]);
    expect(plan.flights.every((f) => f.faceDown === false)).toBe(true);
    expect(plan.flights.every((f) => f.durationMs > 0)).toBe(true);
    expect(plan.endsAtMs).toBe(
      Math.max(...plan.flights.map((f) => f.landAtMs))
    );
  });

  it("keeps the side when it does not change", () => {
    const plan = planMulliganMove({
      from: fan,
      to: deck,
      staggerMs: 45,
      faceDownFrom: false,
      faceDownTo: false,
    });
    expect(plan.flights.every((f) => f.flipAtMs === null)).toBe(true);
  });

  it("moves everything at once under reduced motion", () => {
    const plan = planMulliganMove({
      from: fan,
      to: deck,
      staggerMs: 50,
      faceDownFrom: false,
      faceDownTo: true,
      reducedMotion: true,
    });
    expect(plan.endsAtMs).toBe(0);
    expect(plan.flights.map((f) => f.flipAtMs)).toEqual([0, 0, 0]);
  });
});
