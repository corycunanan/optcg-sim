/**
 * OPT-1077 — the battle outcome and power changes the worker computes for the
 * battle line (PROMPT-SPEC.md §7.4).
 *
 * Covers each outcome, a tie, [Double Attack], a damage replacement, a K.O.
 * replacement, a battle prohibition, the per-source power change list, and the
 * Counter drag tags, which only the defender receives.
 */

import { describe, expect, it } from "vitest";
import type { CardData, CardInstance, GameState } from "../types.js";
import type { RuntimeActiveEffect, RuntimeProhibition } from "../engine/effect-types.js";
import { buildBattlePreview } from "../engine/battle-preview.js";
import { visibleStateForPlayer } from "../session/visibility.js";
import { runPipeline } from "../engine/pipeline.js";
import { CARDS, createBattleReadyState, createTestCardDb } from "./factories.js";

function openBattle(
  state: GameState,
  attacker: CardInstance,
  target: CardInstance,
  step: "COUNTER_STEP" | "DAMAGE_STEP" = "COUNTER_STEP",
): GameState {
  return {
    ...state,
    turn: {
      ...state.turn,
      battleSubPhase: step,
      battle: {
        step,
        battleId: "battle-1",
        attackerInstanceId: attacker.instanceId,
        targetInstanceId: target.instanceId,
        attackerPower: 0,
        defenderPower: 0,
        counterPowerAdded: 0,
        blockerActivated: false,
      },
    },
    eventLog: [
      ...state.eventLog,
      {
        type: "ATTACK_DECLARED",
        playerIndex: attacker.controller,
        payload: {
          attackerInstanceId: attacker.instanceId,
          targetInstanceId: target.instanceId,
          attackerPower: 0,
        },
        timestamp: 1,
      },
    ],
  };
}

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

function replaceCard(
  state: GameState,
  player: 0 | 1,
  instanceId: string,
  update: (card: CardInstance) => CardInstance,
): GameState {
  const players = [...state.players] as GameState["players"];
  players[player] = {
    ...players[player],
    characters: players[player].characters.map((card) =>
      card && card.instanceId === instanceId ? update(card) : card,
    ),
  };
  return { ...state, players };
}

/** Swap player 0's attacking Character for a card that beats the Leader. */
function strongAttacker(state: GameState): GameState {
  return replaceCard(state, 0, "char-0-v1", (card) => ({
    ...card,
    cardId: CARDS.UNBLOCKABLE.id,
  }));
}

function withLife(state: GameState, player: 0 | 1, count: number): GameState {
  const players = [...state.players] as GameState["players"];
  players[player] = { ...players[player], life: players[player].life.slice(0, count) };
  return { ...state, players };
}

function withHand(state: GameState, player: 0 | 1, hand: CardInstance[]): GameState {
  const players = [...state.players] as GameState["players"];
  players[player] = { ...players[player], hand };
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

function powerEffect(
  state: GameState,
  sourceInstanceId: string,
  appliesTo: string[],
  amount: number,
): GameState {
  const effect: RuntimeActiveEffect = {
    id: `power-${amount}`,
    sourceCardInstanceId: sourceInstanceId,
    sourceEffectBlockId: "block-1",
    category: "permanent",
    modifiers: [{ type: "MODIFY_POWER", params: { amount } }],
    duration: { type: "THIS_TURN" },
    expiresAt: { wave: "END_OF_TURN", turn: state.turn.number, player: 0 },
    controller: 0,
    appliesTo,
    timestamp: 1,
  };
  return { ...state, activeEffects: [...state.activeEffects, effect as never] };
}

describe("OPT-1077 battle preview — outcomes", () => {
  it("says the Leader takes 1 damage", () => {
    const { state, cardDb } = base();
    const attacking = strongAttacker(state);
    const preview = buildBattlePreview(
      openBattle(attacking, character(attacking, 0, "v1"), attacking.players[1].leader),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({ kind: "TAKE_DAMAGE", damage: 1 });
    expect(preview?.battleId).toBe("battle-1");
    expect(preview?.attacker.power).toBe(CARDS.UNBLOCKABLE.power);
    expect(preview?.target.power).toBe(CARDS.LEADER.power);
  });

  it("says the Leader takes 2 damage with [Double Attack]", () => {
    const { state, cardDb } = base();
    const withDoubleAttack = replaceCard(state, 0, "char-0-v1", (card) => ({
      ...card,
      cardId: CARDS.DOUBLE_ATK.id,
    }));
    const preview = buildBattlePreview(
      openBattle(
        withDoubleAttack,
        character(withDoubleAttack, 0, "v1"),
        withDoubleAttack.players[1].leader,
      ),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({ kind: "TAKE_DAMAGE", damage: 2 });
  });

  it("says the defender loses the game at 0 Life", () => {
    const { state, cardDb } = base();
    const noLife = strongAttacker(withLife(state, 1, 0));
    const preview = buildBattlePreview(
      openBattle(noLife, character(noLife, 0, "v1"), noLife.players[1].leader),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({ kind: "LOSE_GAME" });
  });

  it("says the defender takes 1 damage, not the game, from [Double Attack] at 1 Life (OPT-1116)", () => {
    const { state, cardDb } = base();
    const oneLife = replaceCard(withLife(state, 1, 1), 0, "char-0-v1", (card) => ({
      ...card,
      cardId: CARDS.DOUBLE_ATK.id,
    }));
    const preview = buildBattlePreview(
      openBattle(oneLife, character(oneLife, 0, "v1"), oneLife.players[1].leader),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({ kind: "TAKE_DAMAGE", damage: 1 });
  });

  it("names the Character that would be K.O.'d", () => {
    const { state, cardDb } = base();
    const attacker = replaceCard(state, 0, "char-0-v1", (card) => ({
      ...card,
      cardId: CARDS.DOUBLE_ATK.id,
    }));
    const target = character(attacker, 1, "v1");
    const preview = buildBattlePreview(
      openBattle(attacker, character(attacker, 0, "v1"), target),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({ kind: "KO", koInstanceId: target.instanceId });
  });

  it("says nothing happens when the attacker's power is lower", () => {
    const { state, cardDb } = base();
    const weaker = replaceCard(state, 0, "char-0-v1", (card) => ({
      ...card,
      cardId: CARDS.RUSH.id,
    }));
    const preview = buildBattlePreview(
      openBattle(weaker, character(weaker, 0, "v1"), character(weaker, 1, "v1")),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({ kind: "NO_DAMAGE" });
  });

  it("gives a tie to the attacker (rule 7-1-4-1)", () => {
    const { state, cardDb } = base();
    const attacker = character(state, 0, "v1");
    const target = character(state, 1, "v1");
    expect(CARDS.VANILLA.power).toBe(CARDS.VANILLA.power);

    const preview = buildBattlePreview(openBattle(state, attacker, target), 1, cardDb);
    expect(preview?.attacker.power).toBe(preview?.target.power);
    expect(preview?.outcome?.kind).toBe("KO");
  });
});

describe("OPT-1077 battle preview — prohibitions and replacements", () => {
  it("says the result is prevented by a battle prohibition", () => {
    const { state, cardDb } = base();
    const target = character(state, 1, "v1");
    const prohibition: RuntimeProhibition = {
      id: "cannot-ko",
      sourceCardInstanceId: state.players[1].leader.instanceId,
      sourceEffectBlockId: "block-1",
      prohibitionType: "CANNOT_BE_KO",
      scope: { cause: "BATTLE" },
      duration: { type: "THIS_TURN" },
      controller: 1,
      appliesTo: [target.instanceId],
      usesRemaining: null,
    };
    const attacker = replaceCard(state, 0, "char-0-v1", (card) => ({
      ...card,
      cardId: CARDS.DOUBLE_ATK.id,
    }));

    const preview = buildBattlePreview(
      openBattle(
        { ...attacker, prohibitions: [prohibition as never] },
        character(attacker, 0, "v1"),
        target,
      ),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({ kind: "PREVENTED", preventedBy: "PROHIBITION" });
  });

  it("says the result is prevented by a mandatory K.O. replacement", () => {
    const { state, cardDb } = base();
    const target = character(state, 1, "v1");
    const guard = character(state, 1, "b1");
    const replacement: RuntimeActiveEffect = {
      id: "ko-replacement",
      sourceCardInstanceId: guard.instanceId,
      sourceEffectBlockId: "block-1",
      category: "replacement",
      modifiers: [
        {
          type: "REPLACEMENT_EFFECT",
          params: {
            trigger: "WOULD_BE_KO",
            target_filter: { card_type: "CHARACTER", exclude_self: true },
            replacement_actions: [{ type: "TRASH_CARD", target: { type: "SELF" } }],
            optional: false,
            once_per_turn: false,
          },
        },
      ],
      duration: { type: "PERMANENT" },
      expiresAt: { wave: "SOURCE_LEAVES_ZONE" },
      controller: 1,
      appliesTo: [],
      timestamp: 1,
    };
    const attacker = replaceCard(state, 0, "char-0-v1", (card) => ({
      ...card,
      cardId: CARDS.DOUBLE_ATK.id,
    }));

    const preview = buildBattlePreview(
      openBattle(
        { ...attacker, activeEffects: [replacement as never] },
        character(attacker, 0, "v1"),
        target,
      ),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({ kind: "PREVENTED", preventedBy: "REPLACEMENT" });
  });

  it("keeps the declined outcome and flags an optional damage replacement", () => {
    const { state, cardDb } = base();
    const guard = character(state, 1, "b1");
    const replacement: RuntimeActiveEffect = {
      id: "damage-replacement",
      sourceCardInstanceId: guard.instanceId,
      sourceEffectBlockId: "block-1",
      category: "replacement",
      modifiers: [
        {
          type: "REPLACEMENT_EFFECT",
          params: {
            trigger: "WOULD_TAKE_DAMAGE",
            replacement_actions: [{ type: "TRASH_CARD", target: { type: "SELF" } }],
            optional: true,
            once_per_turn: false,
          },
        },
      ],
      duration: { type: "PERMANENT" },
      expiresAt: { wave: "SOURCE_LEAVES_ZONE" },
      controller: 1,
      appliesTo: [],
      timestamp: 1,
    };

    const attacking = strongAttacker(state);
    const preview = buildBattlePreview(
      openBattle(
        { ...attacking, activeEffects: [replacement as never] },
        character(attacking, 0, "v1"),
        attacking.players[1].leader,
      ),
      1,
      cardDb,
    );

    expect(preview?.outcome).toEqual({
      kind: "TAKE_DAMAGE",
      damage: 1,
      mayChange: true,
    });
  });

  it("leaves the state and its RNG untouched", () => {
    const { state, cardDb } = base();
    const guard = character(state, 1, "b1");
    const replacement: RuntimeActiveEffect = {
      id: "ko-replacement",
      sourceCardInstanceId: guard.instanceId,
      sourceEffectBlockId: "block-1",
      category: "replacement",
      modifiers: [
        {
          type: "REPLACEMENT_EFFECT",
          params: {
            trigger: "WOULD_BE_KO",
            target_filter: { card_type: "CHARACTER", exclude_self: true },
            replacement_actions: [{ type: "TRASH_CARD", target: { type: "SELF" } }],
            optional: false,
            once_per_turn: false,
          },
        },
      ],
      duration: { type: "PERMANENT" },
      expiresAt: { wave: "SOURCE_LEAVES_ZONE" },
      controller: 1,
      appliesTo: [],
      timestamp: 1,
    };
    const battleState = openBattle(
      { ...state, activeEffects: [replacement as never] },
      character(state, 0, "v1"),
      character(state, 1, "v1"),
    );
    const before = JSON.stringify(battleState);

    buildBattlePreview(battleState, 0, cardDb);
    buildBattlePreview(battleState, 1, cardDb);

    expect(JSON.stringify(battleState)).toBe(before);
  });
});

describe("OPT-1077 battle preview — power changes", () => {
  it("lists the DON!! bonus and each effect by source card", () => {
    const { state, cardDb } = base();
    const attacker = replaceCard(state, 0, "char-0-v1", (card) => ({
      ...card,
      attachedDon: [{ instanceId: "don-p0-0", state: "ACTIVE", attachedTo: card.instanceId }],
    }));
    const buffed = powerEffect(
      attacker,
      attacker.players[0].leader.instanceId,
      ["char-0-v1"],
      2000,
    );
    const preview = buildBattlePreview(
      openBattle(buffed, character(buffed, 0, "v1"), buffed.players[1].leader),
      0,
      cardDb,
    );

    expect(preview?.attacker.basePower).toBe(CARDS.VANILLA.power);
    expect(preview?.attacker.powerChanges).toEqual([
      { sourceCardId: null, kind: "DON", amount: 1000 },
      {
        sourceCardId: CARDS.LEADER.id,
        sourceInstanceId: buffed.players[0].leader.instanceId,
        kind: "EFFECT",
        amount: 2000,
      },
    ]);
    expect(preview?.attacker.powerChangeTotal).toBe(3000);
    expect(preview?.attacker.power).toBe((CARDS.VANILLA.power ?? 0) + 3000);
  });

  it("lists each Counter card played in this battle", () => {
    const { state, cardDb } = base();
    const target = character(state, 1, "v1");
    const battleState = openBattle(state, character(state, 0, "v1"), target);
    const countered: GameState = {
      ...battleState,
      turn: {
        ...battleState.turn,
        battle: { ...battleState.turn.battle!, counterPowerAdded: 2000 },
      },
      eventLog: [
        ...battleState.eventLog,
        {
          type: "COUNTER_USED",
          playerIndex: 1,
          payload: {
            cardId: CARDS.COUNTER.id,
            counterValue: 2000,
            counterTargetInstanceId: target.instanceId,
          },
          timestamp: 2,
        },
      ],
    };

    const preview = buildBattlePreview(countered, 1, cardDb);
    expect(preview?.target.powerChanges).toEqual([
      { sourceCardId: CARDS.COUNTER.id, kind: "COUNTER", amount: 2000 },
    ]);
    expect(preview?.target.power).toBe((CARDS.VANILLA.power ?? 0) + 2000);
    expect(preview?.outcome).toEqual({ kind: "NO_DAMAGE" });
  });
});

describe("OPT-1077 battle preview — power changes match the evaluator (Codex review on #906)", () => {
  function withModifiers(
    state: GameState,
    id: string,
    modifiers: RuntimeActiveEffect["modifiers"],
    appliesTo: string[],
  ): GameState {
    const effect: RuntimeActiveEffect = {
      id,
      sourceCardInstanceId: state.players[0].leader.instanceId,
      sourceEffectBlockId: id,
      category: "permanent",
      modifiers,
      duration: { type: "THIS_TURN" },
      expiresAt: { wave: "END_OF_TURN", turn: state.turn.number, player: 0 },
      controller: 0,
      appliesTo,
      timestamp: 1,
    };
    return { ...state, activeEffects: [...state.activeEffects, effect as never] };
  }

  it("resolves a dynamic amount, so the list adds up to the power shown", () => {
    const { state, cardDb } = base();
    const attacker = character(state, 0, "v1");
    const name = cardDb.get(attacker.cardId)!.name;
    const buffed = withModifiers(
      state,
      "per-count",
      [
        {
          type: "MODIFY_POWER",
          params: {
            amount: {
              type: "PER_COUNT",
              source: "MATCHING_CARDS_ON_FIELD",
              multiplier: 1000,
              filter: { name },
            },
          },
        } as never,
      ],
      [attacker.instanceId],
    );
    const preview = buildBattlePreview(
      openBattle(buffed, character(buffed, 0, "v1"), buffed.players[1].leader),
      0,
      cardDb,
    );
    const effects = preview!.attacker.powerChanges.filter((change) => change.kind === "EFFECT");
    expect(effects).toHaveLength(1);
    expect(effects[0].amount).toBeGreaterThan(0);
    expect(preview!.attacker.powerChangeTotal).toBe(effects[0].amount);
  });

  it("lists only the highest base setting, which is the one applied", () => {
    const { state, cardDb } = base();
    const attacker = character(state, 0, "v1");
    const set = (value: number) => [{ type: "SET_POWER", params: { value } }] as never;
    const twoSetters = withModifiers(
      withModifiers(state, "set-low", set(1000), [attacker.instanceId]),
      "set-high",
      set(9000),
      [attacker.instanceId],
    );
    const preview = buildBattlePreview(
      openBattle(twoSetters, character(twoSetters, 0, "v1"), twoSetters.players[1].leader),
      0,
      cardDb,
    );
    const effects = preview!.attacker.powerChanges.filter((change) => change.kind === "EFFECT");
    expect(effects).toEqual([expect.objectContaining({ amount: 9000, sets: true })]);
    expect(preview!.attacker.power).toBe(9000);
  });
});

describe("OPT-1077 battle preview — a player-scoped Counter prohibition (Codex review on #906)", () => {
  it("marks every Counter unplayable when the defender cannot use Counters", () => {
    const { state, cardDb } = base();
    const target = character(state, 1, "v1");
    const withCards = withHand(state, 1, [handCard(CARDS.COUNTER.id, 1, "counter")]);
    const prohibition: RuntimeProhibition = {
      id: "no-counters",
      sourceCardInstanceId: withCards.players[0].leader.instanceId,
      sourceEffectBlockId: "block-1",
      prohibitionType: "CANNOT_USE_COUNTER",
      scope: {},
      duration: { type: "THIS_TURN" },
      controller: 1,
      appliesTo: [],
      usesRemaining: null,
    };
    const battleState = openBattle(
      { ...withCards, prohibitions: [prohibition as never] },
      character(withCards, 0, "v1"),
      target,
    );
    const preview = buildBattlePreview(battleState, 1, cardDb);
    expect(preview?.counterOptions?.map((option) => option.playable)).toEqual([false]);
  });
});

describe("OPT-1077 battle preview — Counter options and transport", () => {
  it("gives the defender the power their target would have with each Counter", () => {
    const { state, cardDb } = base();
    const target = character(state, 1, "v1");
    const defenderHand = [
      handCard(CARDS.COUNTER.id, 1, "counter"),
      handCard(CARDS.RUSH.id, 1, "no-counter"),
      handCard(CARDS.EVENT_COUNTER.id, 1, "event"),
    ];
    const withCards = withHand(state, 1, defenderHand);
    const battleState = openBattle(withCards, character(withCards, 0, "v1"), target);

    const preview = buildBattlePreview(battleState, 1, cardDb);
    expect(preview?.counterOptions).toEqual([
      {
        instanceId: "hand-1-counter",
        cardId: CARDS.COUNTER.id,
        counterPower: CARDS.COUNTER.counter,
        targetPowerAfter: (CARDS.VANILLA.power ?? 0) + (CARDS.COUNTER.counter ?? 0),
        playable: true,
      },
    ]);
  });

  it("never gives the attacker the defender's Counter cards", () => {
    const { state, cardDb } = base();
    const defenderHand = [handCard(CARDS.COUNTER.id, 1, "counter")];
    const withCards = withHand(state, 1, defenderHand);
    const battleState = openBattle(
      withCards,
      character(withCards, 0, "v1"),
      character(withCards, 1, "v1"),
    );

    const attackerView = visibleStateForPlayer(battleState, cardDb, 0);
    const defenderView = visibleStateForPlayer(battleState, cardDb, 1);

    expect(attackerView.battlePreview?.counterOptions).toBeUndefined();
    expect(JSON.stringify(attackerView.battlePreview)).not.toContain("hand-1-counter");
    expect(defenderView.battlePreview?.counterOptions).toHaveLength(1);
  });

  it("gives no Counter options outside the Counter Step", () => {
    const { state, cardDb } = base();
    const withCards = withHand(state, 1, [handCard(CARDS.COUNTER.id, 1, "counter")]);
    const battleState = openBattle(
      withCards,
      character(withCards, 0, "v1"),
      character(withCards, 1, "v1"),
      "DAMAGE_STEP",
    );

    expect(buildBattlePreview(battleState, 1, cardDb)?.counterOptions).toBeUndefined();
  });

  it("is absent with no battle open, and when a combatant has left the field", () => {
    const { state, cardDb } = base();
    expect(buildBattlePreview(state, 0, cardDb)).toBeNull();
    expect(visibleStateForPlayer(state, cardDb, 0).battlePreview).toBeUndefined();

    const battleState = openBattle(state, character(state, 0, "v1"), character(state, 1, "v1"));
    const left = replaceCard(battleState, 1, "char-1-v1", () => null as never);
    expect(buildBattlePreview(left, 0, cardDb)).toBeNull();
  });

  it("rides on both seats' snapshots while a battle is open, with the outcome on the defender's only", () => {
    const { state, cardDb } = base();
    const attacking = strongAttacker(state);
    const battleState = openBattle(
      attacking,
      character(attacking, 0, "v1"),
      attacking.players[1].leader,
    );

    for (const seat of [0, 1] as const) {
      const view = visibleStateForPlayer(battleState, cardDb, seat);
      expect(view.battlePreview?.step).toBe("COUNTER_STEP");
    }
    // OPT-1117: the outcome's replacement checks can turn on the defender's
    // hand, so the attacker gets the powers and not the result.
    expect(visibleStateForPlayer(battleState, cardDb, 1).battlePreview?.outcome).toEqual({
      kind: "TAKE_DAMAGE",
      damage: 1,
    });
    expect(visibleStateForPlayer(battleState, cardDb, 0).battlePreview).not.toHaveProperty(
      "outcome",
    );
  });
});

/** Rows add up to the total, a "becomes" row counting as its new power minus the printed one. */
function rowsSum(combatant: { basePower: number; powerChanges: { amount: number; sets?: boolean }[] }) {
  return combatant.powerChanges.reduce(
    (sum, change) => sum + (change.sets ? change.amount - combatant.basePower : change.amount),
    0,
  );
}

describe("OPT-1116 battle preview — agrees with the engine's Damage Step", () => {
  /**
   * Declare `attackerId` on player 1's Leader, read the defender's preview at
   * the Counter Step, then let the battle resolve through the real pipeline.
   */
  function playThrough(state: GameState, cardDb: Map<string, CardData>, attackerId: string) {
    let result = runPipeline(
      state,
      {
        type: "DECLARE_ATTACK",
        attackerInstanceId: attackerId,
        targetInstanceId: state.players[1].leader.instanceId,
      },
      cardDb,
      0,
    );
    expect(result.valid).toBe(true);
    let preview: ReturnType<typeof buildBattlePreview> = null;
    for (let guard = 0; guard < 6 && result.state.turn.battle && !result.gameOver; guard++) {
      if (result.state.turn.battleSubPhase === "COUNTER_STEP") {
        preview = buildBattlePreview(result.state, 1, cardDb);
      }
      result = runPipeline(result.state, { type: "PASS" }, cardDb, 0);
      expect(result.valid).toBe(true);
    }
    expect(preview).not.toBeNull();
    return { preview: preview!, state: result.state, gameOver: result.gameOver };
  }

  function doubleAttackAt(life: number) {
    const { state, cardDb } = base();
    const ready = replaceCard(withLife(state, 1, life), 0, "char-0-v1", (card) => ({
      ...card,
      cardId: CARDS.DOUBLE_ATK.id,
    }));
    return { state: ready, cardDb };
  }

  it("[Double Attack] at 1 Life: the preview says 1 damage (the one Life card that moves) and the game goes on", () => {
    const { state, cardDb } = doubleAttackAt(1);
    const { preview, state: after, gameOver } = playThrough(state, cardDb, "char-0-v1");

    expect(preview.outcome).toEqual({ kind: "TAKE_DAMAGE", damage: 1 });
    expect(gameOver).toBeFalsy();
    expect(after.status).toBe("IN_PROGRESS");
    expect(after.players[1].life).toHaveLength(0);
  });

  it("[Double Attack] at 0 Life: the preview says the defender loses, and they do", () => {
    const { state, cardDb } = doubleAttackAt(0);
    const { preview, state: after } = playThrough(state, cardDb, "char-0-v1");

    expect(preview.outcome).toEqual({ kind: "LOSE_GAME" });
    expect(after.status).toBe("FINISHED");
    expect(after.winner).toBe(0);
  });
});

describe("OPT-1117 battle preview — hidden sources and totals", () => {
  it("names an effect's source in the defender's hand to the defender only", () => {
    const { state, cardDb } = base();
    const hidden = handCard(CARDS.VANILLA.id, 1, "source");
    const withSource = withHand(state, 1, [hidden]);
    const target = character(withSource, 1, "v1");
    const buffed = powerEffect(withSource, hidden.instanceId, [target.instanceId], 1000);
    const battleState = openBattle(buffed, character(buffed, 0, "v1"), target);

    const attackerRows = buildBattlePreview(battleState, 0, cardDb)!.target.powerChanges;
    const defenderRows = buildBattlePreview(battleState, 1, cardDb)!.target.powerChanges;

    expect(attackerRows).toEqual([{ sourceCardId: null, kind: "EFFECT", amount: 1000 }]);
    expect(defenderRows).toEqual([
      {
        sourceCardId: CARDS.VANILLA.id,
        sourceInstanceId: hidden.instanceId,
        kind: "EFFECT",
        amount: 1000,
      },
    ]);
    const attackerView = visibleStateForPlayer(battleState, cardDb, 0);
    expect(JSON.stringify(attackerView.battlePreview)).not.toContain(hidden.instanceId);
  });

  it("names a source in a deck to neither player", () => {
    const { state, cardDb } = base();
    const deckCard = state.players[1].deck[0];
    const target = character(state, 1, "v1");
    const buffed = powerEffect(state, deckCard.instanceId, [target.instanceId], 1000);
    const battleState = openBattle(buffed, character(buffed, 0, "v1"), target);

    for (const seat of [0, 1] as const) {
      expect(buildBattlePreview(battleState, seat, cardDb)!.target.powerChanges).toEqual([
        { sourceCardId: null, kind: "EFFECT", amount: 1000 },
      ]);
    }
  });

  it("lists rows that add up to the total shown", () => {
    const { state, cardDb } = base();
    const attacker = replaceCard(state, 0, "char-0-v1", (card) => ({
      ...card,
      attachedDon: [{ instanceId: "don-p0-0", state: "ACTIVE", attachedTo: card.instanceId }],
    }));
    const buffed = powerEffect(
      powerEffect(attacker, attacker.players[0].leader.instanceId, ["char-0-v1"], 2000),
      attacker.players[1].leader.instanceId,
      ["char-1-v1"],
      -1000,
    );
    const battleState = openBattle(buffed, character(buffed, 0, "v1"), character(buffed, 1, "v1"));

    for (const seat of [0, 1] as const) {
      const preview = buildBattlePreview(battleState, seat, cardDb)!;
      for (const combatant of [preview.attacker, preview.target]) {
        expect(rowsSum(combatant)).toBe(combatant.powerChangeTotal);
        expect(combatant.powerChangeTotal).toBe(combatant.power - combatant.basePower);
      }
    }
  });
});
