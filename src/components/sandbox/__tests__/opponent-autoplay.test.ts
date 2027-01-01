import { describe, expect, it } from "vitest";
import {
  hydrateToGameState,
  opponentBattleReply,
} from "@/components/sandbox/sandbox-engine-session-provider";
import {
  attackBlockedPlaygroundScenario,
  attackPlaygroundScenario,
} from "@/lib/sandbox/scenarios/playground/attack-playground";
import type { GameState } from "@engine/types";

function inBattle(state: GameState, step: "BLOCK_STEP" | "COUNTER_STEP", blockerActivated = false): GameState {
  return {
    ...state,
    turn: {
      ...state.turn,
      battleSubPhase: step,
      battle: {
        step,
        battleId: "b1",
        attackerInstanceId: "p0-char-usopp-1",
        targetInstanceId: "p1-leader",
        attackerPower: 6000,
        defenderPower: 5000,
        counterPowerAdded: 0,
        blockerActivated,
      },
    } as GameState["turn"],
  };
}

describe("sandbox opponent autoplay (OPT-1172)", () => {
  it("passes the Block and Counter Steps when it has no Blocker to use", () => {
    const state = hydrateToGameState(attackPlaygroundScenario.initialState);
    expect(opponentBattleReply(state, 0)).toBeNull();
    expect(opponentBattleReply(inBattle(state, "BLOCK_STEP"), 0)).toEqual({ type: "PASS" });
    expect(opponentBattleReply(inBattle(state, "COUNTER_STEP"), 0)).toEqual({ type: "PASS" });
  });

  it("blocks with its chosen Blocker once", () => {
    const state = hydrateToGameState(attackBlockedPlaygroundScenario.initialState);
    const blockWith = attackBlockedPlaygroundScenario.opponentAutoplay?.blockWith;
    expect(opponentBattleReply(inBattle(state, "BLOCK_STEP"), 0, blockWith)).toEqual({
      type: "DECLARE_BLOCKER",
      blockerInstanceId: "p1-char-chopper",
    });
    expect(opponentBattleReply(inBattle(state, "BLOCK_STEP", true), 0, blockWith)).toEqual({ type: "PASS" });
  });

  it("does not answer for the viewer", () => {
    const state = hydrateToGameState(attackPlaygroundScenario.initialState);
    expect(opponentBattleReply(inBattle(state, "BLOCK_STEP"), 1)).toBeNull();
  });
});
