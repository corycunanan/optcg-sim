import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameEvent } from "@shared/game-types";
import {
  LIFE_DAMAGE_PULSE_DURATION_MS,
  useLifeDamagePulse,
} from "./use-life-damage-pulse";
import { BEAT_GAP_MS, strikeGapMs, strikeMs } from "@/lib/game/event-timeline";
import { cardFizzle } from "@/lib/motion";

const FIZZLE_MS = Math.round(cardFizzle.transition.duration * 1000);

const motionState = vi.hoisted(() => ({ reduced: false }));

vi.mock("motion/react", () => ({
  useReducedMotion: () => motionState.reduced,
}));

function damageEvent(
  timestamp: number,
  attackerIndex: 0 | 1,
  lethal = false
): GameEvent {
  return {
    type: "DAMAGE_DEALT",
    playerIndex: attackerIndex,
    timestamp,
    payload: {
      amount: 1,
      attackerInstanceId: "attacker-1",
      attackerType: "LEADER",
      lethal,
    },
  };
}

let renderer: ReactTestRenderer | null = null;

/** Battle damage waits for the strike beat to land (OPT-1174). */
async function passStrike() {
  await act(async () => {
    vi.advanceTimersByTime(strikeMs() + strikeGapMs());
    await Promise.resolve();
  });
}

function Probe({ eventLog }: { eventLog: GameEvent[] }) {
  const activePlayers = useLifeDamagePulse(eventLog);
  return (
    <output>
      {Array.from(activePlayers, ([key, nonce]) => `${key}:${nonce}`).join(",")}
    </output>
  );
}

function readActivePlayers(): Map<number, number> {
  const value = renderer?.root.findByType("output").children.join("") ?? "";
  return new Map(
    value
      ? value.split(",").map((entry) => {
          const [key, nonce] = entry.split(":").map(Number);
          return [key, nonce] as const;
        })
      : []
  );
}

async function render(eventLog: GameEvent[]) {
  await act(async () => {
    if (renderer) renderer.update(<Probe eventLog={eventLog} />);
    else renderer = create(<Probe eventLog={eventLog} />);
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  motionState.reduced = false;
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
  vi.useRealTimers();
});

describe("useLifeDamagePulse", () => {
  it("pulses the life owner opposite the battle attacker", async () => {
    await render([]);
    await render([damageEvent(1, 0)]);
    expect(readActivePlayers().size).toBe(0);
    await passStrike();
    expect(readActivePlayers()).toEqual(new Map([[1, 1]]));

    act(() => {
      vi.advanceTimersByTime(LIFE_DAMAGE_PULSE_DURATION_MS);
    });
    expect(readActivePlayers().size).toBe(0);
  });

  it("pulses the damaged player's life for self-inflicted effect damage (OPT-887)", async () => {
    await render([]);
    await render([{
      type: "DAMAGE_DEALT",
      playerIndex: 0,
      timestamp: 1,
      payload: { amount: 1, damageSource: "EFFECT", damagedPlayerIndex: 0, sourceCardInstanceId: "src", firstDamageOfEffect: true },
    }]);
    expect(readActivePlayers()).toEqual(new Map([[0, 1]]));
  });

  it("emits two observable pulses for Double Attack damage in one update", async () => {
    await render([]);
    await render([damageEvent(1, 0), damageEvent(2, 0)]);
    await passStrike();
    expect(readActivePlayers()).toEqual(new Map([[1, 1]]));

    act(() => {
      vi.advanceTimersByTime(LIFE_DAMAGE_PULSE_DURATION_MS);
    });
    expect(readActivePlayers()).toEqual(new Map([[1, 2]]));

    act(() => {
      vi.advanceTimersByTime(LIFE_DAMAGE_PULSE_DURATION_MS);
    });
    expect(readActivePlayers().size).toBe(0);
  });

  it("waits for the steps before it in the same update (OPT-1040)", async () => {
    const knockOut: GameEvent = {
      type: "CARD_KO",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cardId: "OP01-002",
        cardInstanceId: "k1",
        cause: "effect",
        preKO_donCount: 0,
      },
    };
    await render([]);
    await render([knockOut, damageEvent(2, 0)]);
    expect(readActivePlayers().size).toBe(0);

    await act(async () => {
      vi.advanceTimersByTime(FIZZLE_MS + BEAT_GAP_MS);
      await Promise.resolve();
    });
    expect(readActivePlayers().size).toBe(0);
    await passStrike();
    expect(readActivePlayers()).toEqual(new Map([[1, 1]]));
  });

  it("ignores lethal leader damage because it removes no life card", async () => {
    await render([]);
    await render([damageEvent(1, 1, true)]);
    expect(readActivePlayers().size).toBe(0);
  });

  it("short-circuits life-impact feedback for reduced motion", async () => {
    motionState.reduced = true;
    await render([]);
    await render([damageEvent(1, 1)]);
    expect(readActivePlayers().size).toBe(0);
  });
});
