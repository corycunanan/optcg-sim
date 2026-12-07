/**
 * OPT-1078 — the Block Step is skipped with no usable [Blocker], and the
 * Counter Step at 0 cards in hand (PROMPT-SPEC.md §7.2, §7.3, §9).
 *
 * Both reasons are public. A hand with cards always waits for Pass, whatever
 * those cards are, and the skip never runs before the effects that fire
 * between the steps.
 */

import { describe, expect, it } from "vitest";
import type { CardData, CardInstance, GameState } from "../types.js";
import type { RuntimeProhibition } from "../engine/effect-types.js";
import { SessionCoordinator } from "../session/coordinator.js";
import { skippableBattleStep } from "../engine/battle-step-skip.js";
import { CARDS, createBattleReadyState, createTestCardDb } from "./factories.js";

function base(): { state: GameState; cardDb: Map<string, CardData> } {
  const cardDb = createTestCardDb();
  return { state: createBattleReadyState(cardDb), cardDb };
}

function character(state: GameState, player: 0 | 1, suffix: string): CardInstance {
  const card = state.players[player].characters.find(
    (candidate): candidate is CardInstance =>
      candidate !== null && candidate.instanceId === `char-${player}-${suffix}`,
  );
  if (!card) throw new Error(`missing char-${player}-${suffix}`);
  return card;
}

function withHand(state: GameState, player: 0 | 1, hand: CardInstance[]): GameState {
  const players = [...state.players] as GameState["players"];
  players[player] = { ...players[player], hand };
  return { ...state, players };
}

function withCharacters(
  state: GameState,
  player: 0 | 1,
  characters: (CardInstance | null)[],
): GameState {
  const players = [...state.players] as GameState["players"];
  players[player] = {
    ...players[player],
    characters: [...characters, null, null, null, null, null].slice(0, 5),
  };
  return { ...state, players };
}

function handCard(cardId: string, player: 0 | 1, suffix: string): CardInstance {
  return {
    instanceId: `hand-${player}-${suffix}`,
    cardId,
    zone: "HAND",
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: player,
    owner: player,
  };
}

/** Declare an attack through the session, as a player's client would. */
function declareAttack(
  state: GameState,
  cardDb: Map<string, CardData>,
  attacker: CardInstance,
  target: CardInstance,
) {
  const coordinator = new SessionCoordinator({ autoPassUnanswerableBattleSteps: true });
  const result = coordinator.executeAction(
    state,
    [],
    0,
    {
      type: "DECLARE_ATTACK",
      attackerInstanceId: attacker.instanceId,
      targetInstanceId: target.instanceId,
    },
    cardDb,
  );
  if (result.kind !== "applied") {
    throw new Error(`attack was not applied: ${result.kind}`);
  }
  return result;
}

function autoResolvedLines(state: GameState): string[] {
  return state.eventLog
    .filter((event) => event.type === "PROMPT_AUTO_RESOLVED")
    .map((event) => String((event.payload as { detail?: unknown }).detail));
}

describe("OPT-1078 battle step skip — Block Step", () => {
  it("skips the Block Step when the defender has no [Blocker], with a log line", () => {
    const { state, cardDb } = base();
    const noBlockers = withHand(
      withCharacters(state, 1, [character(state, 1, "v1")]),
      1,
      [handCard(CARDS.COUNTER.id, 1, "counter")],
    );

    const result = declareAttack(
      noBlockers,
      cardDb,
      character(noBlockers, 0, "v1"),
      noBlockers.players[1].leader,
    );

    expect(result.state.turn.battleSubPhase).toBe("COUNTER_STEP");
    expect(autoResolvedLines(result.state)).toContain(
      "Block Step skipped: no [Blocker] to activate",
    );
  });

  it("waits in the Block Step when a [Blocker] could be used", () => {
    const { state, cardDb } = base();
    const withBlocker = withHand(state, 1, [handCard(CARDS.COUNTER.id, 1, "counter")]);

    const result = declareAttack(
      withBlocker,
      cardDb,
      character(withBlocker, 0, "v1"),
      withBlocker.players[1].leader,
    );

    expect(result.state.turn.battleSubPhase).toBe("BLOCK_STEP");
    expect(autoResolvedLines(result.state)).toEqual([]);
  });

  it("skips the Block Step when the only [Blocker] cannot block", () => {
    const { state, cardDb } = base();
    const blocker = character(state, 1, "b1");
    const prohibition: RuntimeProhibition = {
      id: "cannot-block",
      sourceCardInstanceId: state.players[0].leader.instanceId,
      sourceEffectBlockId: "block-1",
      prohibitionType: "CANNOT_BLOCK",
      scope: {},
      duration: { type: "THIS_TURN" },
      controller: 1,
      appliesTo: [blocker.instanceId],
      usesRemaining: null,
    };
    const prepared = withHand(
      withCharacters(state, 1, [blocker]),
      1,
      [handCard(CARDS.COUNTER.id, 1, "counter")],
    );

    const result = declareAttack(
      { ...prepared, prohibitions: [prohibition as never] },
      cardDb,
      character(prepared, 0, "v1"),
      prepared.players[1].leader,
    );

    expect(result.state.turn.battleSubPhase).toBe("COUNTER_STEP");
    expect(autoResolvedLines(result.state)).toContain(
      "Block Step skipped: no [Blocker] to activate",
    );
  });
});

describe("OPT-1078 battle step skip — Counter Step", () => {
  it("skips both steps and resolves the battle when the defender's hand is empty", () => {
    const { state, cardDb } = base();
    const empty = withHand(withCharacters(state, 1, [character(state, 1, "v1")]), 1, []);

    const result = declareAttack(
      empty,
      cardDb,
      character(empty, 0, "v1"),
      empty.players[1].leader,
    );

    expect(result.state.turn.battleSubPhase).toBeNull();
    expect(autoResolvedLines(result.state)).toEqual([
      "Block Step skipped: no [Blocker] to activate",
      "Counter Step skipped: no cards in hand",
    ]);
  });

  it("waits for Pass with a hand that holds no Counter card", () => {
    const { state, cardDb } = base();
    // A 0-counter Character: nothing in this hand could be played, but hand
    // contents are private, so the step still waits.
    const noCounters = withHand(
      withCharacters(state, 1, [character(state, 1, "v1")]),
      1,
      [handCard(CARDS.RUSH.id, 1, "rush")],
    );

    const result = declareAttack(
      noCounters,
      cardDb,
      character(noCounters, 0, "v1"),
      noCounters.players[1].leader,
    );

    expect(result.state.turn.battleSubPhase).toBe("COUNTER_STEP");
    expect(autoResolvedLines(result.state)).toEqual([
      "Block Step skipped: no [Blocker] to activate",
    ]);
  });
});

describe("OPT-1078 battle step skip — what is never skipped", () => {
  it("skips nothing while a prompt is pending or the effect stack has work", () => {
    const { state, cardDb } = base();
    const empty = withHand(withCharacters(state, 1, [character(state, 1, "v1")]), 1, []);
    const inBlockStep: GameState = {
      ...empty,
      turn: {
        ...empty.turn,
        battleSubPhase: "BLOCK_STEP",
        battle: {
          step: "BLOCK_STEP",
          battleId: "battle-1",
          attackerInstanceId: character(empty, 0, "v1").instanceId,
          targetInstanceId: empty.players[1].leader.instanceId,
          attackerPower: 4000,
          defenderPower: 5000,
          counterPowerAdded: 0,
          blockerActivated: false,
        },
      },
    };

    expect(skippableBattleStep(inBlockStep, cardDb)).not.toBeNull();
    expect(
      skippableBattleStep(
        {
          ...inBlockStep,
          pendingPrompt: {
            options: {
              promptType: "OPTIONAL_EFFECT",
              effectDescription: "Use this effect?",
            },
            respondingPlayer: 1,
            resumeContext: null,
          },
        },
        cardDb,
      ),
    ).toBeNull();
    expect(
      skippableBattleStep(
        {
          ...inBlockStep,
          effectStack: [{ id: "frame-1" } as never],
        },
        cardDb,
      ),
    ).toBeNull();
  });

  it("skips nothing outside a battle step", () => {
    const { state, cardDb } = base();
    expect(skippableBattleStep(state, cardDb)).toBeNull();
  });
});

describe("OPT-1078 opt-in", () => {
  it("leaves the step open when the coordinator was not asked to auto-pass", () => {
    const coordinator = new SessionCoordinator();
    const state = { status: "IN_PROGRESS" } as unknown as Parameters<SessionCoordinator["passSkippedBattleSteps"]>[0];
    expect(coordinator.passSkippedBattleSteps(state, new Map()).state).toBe(state);
  });
});
