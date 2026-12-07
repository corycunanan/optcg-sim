/**
 * OPT-1110 (reader) — Counter power on a card other than the battle target.
 *
 * Rules §7-1-3-1-1: a [Symbol Counter] raises "their Leader or 1 Character
 * card" during that battle, not only the attacked card. The power given to a
 * non-target card lives on the optional `BattleContext.counterPowerByInstance`
 * and is value layer 4 for that card. USE_COUNTER writes it when the
 * player's counterTargetInstanceId is not the battle target.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../types.js";
import { getEffectivePower } from "../engine/modifiers.js";
import { TurnState } from "../session/persisted-game-state.js";
import { runPipeline } from "../engine/pipeline.js";
import { CARDS, createBattleReadyState, createTestCardDb, padChars } from "./helpers.js";

function battleState() {
  const db = createTestCardDb();
  const state = createBattleReadyState(db) as GameState;
  const defender = state.players[1];
  const ally = {
    instanceId: "ally-1",
    cardId: CARDS.VANILLA.id,
    controller: 1 as const,
    owner: 1 as const,
    zone: "CHARACTER" as const,
    state: "ACTIVE" as const,
    attachedDon: [],
    turnPlayed: 1,
  };
  defender.characters = padChars([ally]);
  const target = defender.leader;
  state.turn.battle = {
    battleId: "b1",
    attackerInstanceId: state.players[0].leader.instanceId,
    targetInstanceId: target.instanceId,
    attackerPower: 5000,
    defenderPower: 5000,
    counterPowerAdded: 1000,
    blockerActivated: false,
  };
  return { db, state, target, ally };
}

describe("OPT-1110 counterPowerByInstance", () => {
  it("adds off-target Counter power to that card only", () => {
    const { db, state, target, ally } = battleState();
    const targetBefore = getEffectivePower(target, db.get(target.cardId)!, state);
    const allyBefore = getEffectivePower(ally, db.get(ally.cardId)!, state);

    state.turn.battle!.counterPowerByInstance = { [ally.instanceId]: 2000 };

    expect(getEffectivePower(ally, db.get(ally.cardId)!, state)).toBe(allyBefore + 2000);
    expect(getEffectivePower(target, db.get(target.cardId)!, state)).toBe(targetBefore);
  });

  it("stacks off-target power on the target with counterPowerAdded", () => {
    const { db, state, target } = battleState();
    const before = getEffectivePower(target, db.get(target.cardId)!, state);
    state.turn.battle!.counterPowerByInstance = { [target.instanceId]: 2000 };
    expect(getEffectivePower(target, db.get(target.cardId)!, state)).toBe(before + 2000);
  });

  it("ends with the battle", () => {
    const { db, state, ally } = battleState();
    const base = getEffectivePower(ally, db.get(ally.cardId)!, state);
    state.turn.battle!.counterPowerByInstance = { [ally.instanceId]: 2000 };
    state.turn.battle = null;
    expect(getEffectivePower(ally, db.get(ally.cardId)!, state)).toBe(base);
  });

  it("persists: the strict schema accepts the field and saves without it", () => {
    const { state, ally } = battleState();
    expect(TurnState.safeParse(state.turn).success).toBe(true);
    state.turn.battle!.counterPowerByInstance = { [ally.instanceId]: 2000 };
    const parsed = TurnState.safeParse(JSON.parse(JSON.stringify(state.turn)));
    expect(parsed.success).toBe(true);
    expect(parsed.data?.battle?.counterPowerByInstance).toEqual({ [ally.instanceId]: 2000 });
    state.turn.battle!.counterPowerByInstance = { [ally.instanceId]: Number.NaN };
    expect(TurnState.safeParse(state.turn).success).toBe(false);
  });
});

describe("OPT-1110 USE_COUNTER on a non-target card", () => {
  function counterStep() {
    const f = battleState();
    f.state.turn.activePlayerIndex = 0;
    f.state.turn.battleSubPhase = "COUNTER_STEP";
    f.state.turn.battle!.counterPowerAdded = 0;
    const counter = {
      instanceId: "ctr-1",
      cardId: CARDS.COUNTER.id,
      controller: 1 as const,
      owner: 1 as const,
      zone: "HAND" as const,
      state: "ACTIVE" as const,
      attachedDon: [],
      turnPlayed: 1,
    };
    f.state.players[1].hand = [counter];
    return { ...f, counter };
  }

  it("raises the chosen card, not the attacked one", () => {
    const { db, state, target, ally, counter } = counterStep();
    const allyBefore = getEffectivePower(ally, db.get(ally.cardId)!, state, db);
    const defenderBefore = state.turn.battle!.defenderPower;

    const r = runPipeline(state, { type: "USE_COUNTER", cardInstanceId: counter.instanceId, counterTargetInstanceId: ally.instanceId }, db, 1);
    expect(r.valid, r.error).toBe(true);
    const battle = r.state.turn.battle!;
    expect(battle.counterPowerByInstance).toEqual({ [ally.instanceId]: 2000 });
    expect(battle.counterPowerAdded).toBe(0);
    expect(battle.defenderPower).toBe(defenderBefore);
    const allyAfter = r.state.players[1].characters.find((c) => c?.instanceId === ally.instanceId)!;
    expect(getEffectivePower(allyAfter, db.get(ally.cardId)!, r.state, db)).toBe(allyBefore + 2000);
    expect(r.state.players[1].trash.map((c) => c.cardId)).toContain(counter.cardId);
    const used = r.state.eventLog.find((e) => e.type === "COUNTER_USED");
    expect(used?.payload).toMatchObject({ counterTargetInstanceId: ally.instanceId, counterValue: 2000 });
    expect(target.instanceId).not.toBe(ally.instanceId);
  });

  it("keeps the old path for the attacked card", () => {
    const { db, state, target, counter } = counterStep();
    const r = runPipeline(state, { type: "USE_COUNTER", cardInstanceId: counter.instanceId, counterTargetInstanceId: target.instanceId }, db, 1);
    expect(r.valid, r.error).toBe(true);
    expect(r.state.turn.battle!.counterPowerAdded).toBe(2000);
    expect(r.state.turn.battle!.counterPowerByInstance).toBeUndefined();
  });

  it("rejects an opponent's card as the Counter target", () => {
    const { db, state, counter } = counterStep();
    const r = runPipeline(state, { type: "USE_COUNTER", cardInstanceId: counter.instanceId, counterTargetInstanceId: state.players[0].leader.instanceId }, db, 1);
    expect(r.valid).toBe(false);
  });
});
