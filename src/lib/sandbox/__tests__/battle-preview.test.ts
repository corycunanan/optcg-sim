// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { CardData } from "@engine/types";
import { hydrateToGameState } from "@/components/sandbox/sandbox-engine-session-provider";
import { defendAttackScenario } from "@/lib/sandbox/scenarios/playground/defend-attack";
import { SANDBOX_CARD_DB } from "@/lib/sandbox/sandbox-card-data";
import { sandboxBattlePreview } from "@/lib/sandbox/battle-preview";

const cardDb = new Map<string, CardData>(Object.entries(SANDBOX_CARD_DB));

describe("sandboxBattlePreview (OPT-1122)", () => {
  it("builds the preview a live game gets for the battle on the board", () => {
    const state = hydrateToGameState(defendAttackScenario.initialState);
    const preview = sandboxBattlePreview(
      state,
      defendAttackScenario.initialState.myIndex,
      cardDb
    );
    expect(preview).not.toBeNull();
    expect(preview!.battleId).toBe(state.turn.battle!.battleId);
  });

  it("is null outside a battle", () => {
    const state = hydrateToGameState(defendAttackScenario.initialState);
    const idle = { ...state, turn: { ...state.turn, battle: null } };
    expect(sandboxBattlePreview(idle, 0, cardDb)).toBeNull();
  });
});
