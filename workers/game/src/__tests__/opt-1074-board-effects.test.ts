/**
 * OPT-1074 — the buff and debuff list the board draws its diamonds from.
 *
 * Covers one case per effect kind, the one-entry-per-effect grouping rules,
 * and the hidden-card guarantee: the list never names a card the receiving
 * player's view hides.
 */

import { describe, expect, it } from "vitest";
import type {
  BoardEffectKind,
  BoardEffectSummary,
} from "../../../../shared/game-types.js";
import type { CardData, CardInstance, GameState } from "../types.js";
import type {
  Modifier,
  RuntimeActiveEffect,
  RuntimeProhibition,
} from "../engine/effect-types.js";
import { buildBoardEffectSummaries } from "../engine/board-effects.js";
import { visibleStateForPlayer, visibleStateForSpectator } from "../session/visibility.js";
import { CARDS, createBattleReadyState, createTestCardDb } from "./factories.js";

function battleState(): { state: GameState; cardDb: Map<string, CardData> } {
  const cardDb = createTestCardDb();
  return { state: createBattleReadyState(cardDb), cardDb };
}

function firstCharacter(state: GameState, player: 0 | 1): CardInstance {
  const card = state.players[player].characters.find(
    (character): character is CardInstance => character !== null,
  );
  if (!card) throw new Error(`player ${player} has no character`);
  return card;
}

function withEffect(
  state: GameState,
  effect: Partial<RuntimeActiveEffect> & { modifiers: Modifier[]; appliesTo: string[] },
): GameState {
  const complete: RuntimeActiveEffect = {
    id: "effect-1",
    sourceCardInstanceId: state.players[0].leader.instanceId,
    sourceEffectBlockId: "block-1",
    category: "permanent",
    conditions: undefined,
    duration: { type: "THIS_TURN" },
    expiresAt: { wave: "END_OF_TURN", turn: state.turn.number, player: 0 },
    controller: 0,
    timestamp: 1,
    ...effect,
  };
  return { ...state, activeEffects: [...state.activeEffects, complete] };
}

function withProhibition(
  state: GameState,
  prohibition: Partial<RuntimeProhibition> & Pick<RuntimeProhibition, "prohibitionType">,
): GameState {
  const complete: RuntimeProhibition = {
    id: "prohibition-1",
    sourceCardInstanceId: state.players[0].leader.instanceId,
    sourceEffectBlockId: "block-1",
    scope: {},
    duration: { type: "THIS_TURN" },
    controller: 0,
    appliesTo: [],
    usesRemaining: null,
    ...prohibition,
  } as RuntimeProhibition;
  return { ...state, prohibitions: [...state.prohibitions, complete] };
}

function summaries(state: GameState, cardDb: Map<string, CardData>): BoardEffectSummary[] {
  return buildBoardEffectSummaries(state, state, cardDb);
}

function onlyEntry(state: GameState, cardDb: Map<string, CardData>): BoardEffectSummary {
  const list = summaries(state, cardDb);
  expect(list).toHaveLength(1);
  return list[0];
}

describe("OPT-1074 board effect summaries — one entry per effect kind", () => {
  const modifierCases: Array<{
    name: string;
    modifier: Modifier;
    kind: BoardEffectKind;
    polarity: "BUFF" | "DEBUFF";
    expect?: (entry: BoardEffectSummary) => void;
  }> = [
    {
      name: "power up",
      modifier: { type: "MODIFY_POWER", params: { amount: 2000 } },
      kind: "POWER_UP",
      polarity: "BUFF",
      expect: (entry) => {
        expect(entry.amount).toBe(2000);
        expect(entry.label).toBe("+2000 power");
      },
    },
    {
      name: "power down",
      modifier: { type: "MODIFY_POWER", params: { amount: -1000 } },
      kind: "POWER_DOWN",
      polarity: "DEBUFF",
      expect: (entry) => expect(entry.label).toBe("-1000 power"),
    },
    {
      name: "power set below the printed value",
      modifier: { type: "SET_POWER", params: { value: 1000 } },
      kind: "POWER_SET",
      polarity: "DEBUFF",
      expect: (entry) => expect(entry.label).toBe("Power becomes 1000"),
    },
    {
      name: "power set above the printed value",
      modifier: { type: "SET_POWER", params: { value: 9000 } },
      kind: "POWER_SET",
      polarity: "BUFF",
    },
    {
      name: "cost up",
      modifier: { type: "MODIFY_COST", params: { amount: 1 } },
      kind: "COST_UP",
      polarity: "DEBUFF",
    },
    {
      name: "cost down",
      modifier: { type: "MODIFY_COST", params: { amount: -2 } },
      kind: "COST_DOWN",
      polarity: "BUFF",
      expect: (entry) => expect(entry.label).toBe("-2 cost"),
    },
    {
      name: "cost set above the printed value",
      modifier: { type: "SET_COST", params: { value: 9 } },
      kind: "COST_SET",
      polarity: "DEBUFF",
    },
    {
      name: "cost set below the printed value",
      modifier: { type: "SET_COST", params: { value: 1 } },
      kind: "COST_SET",
      polarity: "BUFF",
      expect: (entry) => expect(entry.label).toBe("Cost becomes 1"),
    },
    {
      name: "granted keyword",
      modifier: { type: "GRANT_KEYWORD", params: { keyword: "Rush" } },
      kind: "KEYWORD_GRANTED",
      polarity: "BUFF",
      expect: (entry) => {
        expect(entry.keyword).toBe("Rush");
        expect(entry.label).toBe("[Rush]");
      },
    },
    {
      name: "removed keyword",
      modifier: { type: "REMOVE_KEYWORD", params: { keyword: "Blocker" } },
      kind: "KEYWORD_REMOVED",
      polarity: "DEBUFF",
      expect: (entry) => expect(entry.label).toBe("Loses [Blocker]"),
    },
    {
      name: "granted attribute",
      modifier: { type: "GRANT_ATTRIBUTE", params: { attribute: "Slash" } },
      kind: "ATTRIBUTE_GRANTED",
      polarity: "BUFF",
      expect: (entry) => expect(entry.attribute).toBe("Slash"),
    },
    {
      name: "negated effects",
      modifier: { type: "NEGATE_EFFECTS", params: {} },
      kind: "EFFECTS_NEGATED",
      polarity: "DEBUFF",
    },
    {
      name: "an effect with no diamond of its own",
      modifier: { type: "MODIFY_COUNTER", params: { amount: 1000 } } as unknown as Modifier,
      kind: "OTHER",
      polarity: "BUFF",
    },
  ];

  for (const testCase of modifierCases) {
    it(`describes ${testCase.name}`, () => {
      const { state, cardDb } = battleState();
      const target = firstCharacter(state, 0);
      const entry = onlyEntry(
        withEffect(state, {
          modifiers: [testCase.modifier],
          appliesTo: [target.instanceId],
        }),
        cardDb,
      );

      expect(entry.kind).toBe(testCase.kind);
      expect(entry.polarity).toBe(testCase.polarity);
      expect(entry.side).toBe(0);
      expect(entry.affectedInstanceIds).toEqual([target.instanceId]);
      expect(entry.wholeSide).toBe(false);
      expect(entry.duration).toEqual({ kind: "THIS_TURN", label: "This turn" });
      expect(entry.source.cardId).toBe(CARDS.LEADER.id);
      expect(entry.source.originLabel).toBe("Leader effect");
      expect(entry.source.controller).toBe(0);
      testCase.expect?.(entry);
    });
  }

  const prohibitionCases: Array<{
    type: string;
    kind: BoardEffectKind;
    polarity: "BUFF" | "DEBUFF";
    label: string;
  }> = [
    { type: "CANNOT_BE_KO", kind: "PROTECTION", polarity: "BUFF", label: "Can't be K.O.'d" },
    { type: "CANNOT_BE_RESTED", kind: "PROTECTION", polarity: "BUFF", label: "Can't be rested" },
    {
      type: "CANNOT_BE_RETURNED_TO_HAND",
      kind: "PROTECTION",
      polarity: "BUFF",
      label: "Can't be returned to hand",
    },
    {
      type: "CANNOT_BE_BLOCKED",
      kind: "CANNOT_BE_BLOCKED",
      polarity: "BUFF",
      label: "Can't be blocked",
    },
    { type: "CANNOT_ATTACK", kind: "CANNOT_ATTACK", polarity: "DEBUFF", label: "Can't attack" },
    { type: "CANNOT_BLOCK", kind: "CANNOT_BLOCK", polarity: "DEBUFF", label: "Can't block" },
    {
      type: "CANNOT_ACTIVATE_EFFECT",
      kind: "CANNOT_ACTIVATE",
      polarity: "DEBUFF",
      label: "Can't activate effects",
    },
    {
      type: "CANNOT_ATTACH_DON",
      kind: "DON_RESTRICTED",
      polarity: "DEBUFF",
      label: "Can't be given DON!!",
    },
    {
      type: "CANNOT_REFRESH",
      kind: "CANNOT_REFRESH",
      polarity: "DEBUFF",
      label: "Won't be set active in the Refresh Phase",
    },
  ];

  for (const testCase of prohibitionCases) {
    it(`describes ${testCase.type}`, () => {
      const { state, cardDb } = battleState();
      const target = firstCharacter(state, 1);
      const entry = onlyEntry(
        withProhibition(state, {
          prohibitionType: testCase.type as RuntimeProhibition["prohibitionType"],
          appliesTo: [target.instanceId],
        }),
        cardDb,
      );

      expect(entry.kind).toBe(testCase.kind);
      expect(entry.polarity).toBe(testCase.polarity);
      expect(entry.label).toBe(testCase.label);
      expect(entry.side).toBe(1);
      expect(entry.affectedInstanceIds).toEqual([target.instanceId]);
      expect(entry.wholeSide).toBe(false);
    });
  }

  it("describes a player-wide restriction as covering the whole side", () => {
    const { state, cardDb } = battleState();
    const entry = onlyEntry(
      withProhibition(state, {
        prohibitionType: "CANNOT_PLAY_EVENT",
        controller: 0,
        scope: { controller: "OPPONENT" },
        appliesTo: [],
      }),
      cardDb,
    );

    expect(entry.kind).toBe("CANNOT_PLAY");
    expect(entry.wholeSide).toBe(true);
    expect(entry.affectedInstanceIds).toEqual([]);
    // The applying player is 0; scope OPPONENT restricts player 1's side.
    expect(entry.side).toBe(1);
  });

  it("skips a prohibition whose uses are spent", () => {
    const { state, cardDb } = battleState();
    const target = firstCharacter(state, 0);
    expect(
      summaries(
        withProhibition(state, {
          prohibitionType: "CANNOT_ATTACK",
          appliesTo: [target.instanceId],
          usesRemaining: 0,
        }),
        cardDb,
      ),
    ).toEqual([]);
  });

  // Codex review on PR #871: every PERMANENT prohibition is removed when its
  // source leaves the field, so it never lasts "for the rest of the game".
  it("labels a permanent prohibition as lasting while its source is in play", () => {
    const { state, cardDb } = battleState();
    const target = firstCharacter(state, 0);
    const entry = onlyEntry(
      withProhibition(state, {
        prohibitionType: "CANNOT_BE_KO",
        appliesTo: [target.instanceId],
        duration: { type: "PERMANENT" },
      }),
      cardDb,
    );
    expect(entry.duration.kind).toBe("PERMANENT");
    expect(entry.duration.label).toBe("While the source card is in play");
  });

  // Codex review on PR #871: a dynamic amount (OP18-005's PER_COUNT aura) is
  // resolved to what it is worth now, never shown as +0.
  it("resolves a dynamic power amount instead of reporting +0", () => {
    const { state, cardDb } = battleState();
    const target = firstCharacter(state, 0);
    const name = cardDb.get(target.cardId)!.name;
    const entry = onlyEntry(
      withEffect(state, {
        modifiers: [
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
          } as Modifier,
        ],
        appliesTo: [target.instanceId],
      }),
      cardDb,
    );
    expect(entry.amount).toBeGreaterThan(0);
    expect(entry.amount! % 1000).toBe(0);
    expect(entry.label).toBe(`+${entry.amount} power`);
    expect(entry.polarity).toBe("BUFF");
  });
});

describe("OPT-1074 board effect summaries — grouping", () => {
  it("makes one entry for an effect that covers several cards", () => {
    const { state, cardDb } = battleState();
    const characters = state.players[0].characters.filter(
      (card): card is CardInstance => card !== null,
    );
    expect(characters.length).toBeGreaterThan(1);

    const entry = onlyEntry(
      withEffect(state, {
        modifiers: [{ type: "MODIFY_POWER", params: { amount: 1000 } }],
        appliesTo: characters.map((card) => card.instanceId),
      }),
      cardDb,
    );
    expect(entry.affectedInstanceIds).toEqual(characters.map((card) => card.instanceId));
  });

  it("makes one entry per modifier of the same effect", () => {
    const { state, cardDb } = battleState();
    const target = firstCharacter(state, 0);
    const list = summaries(
      withEffect(state, {
        modifiers: [
          { type: "MODIFY_POWER", params: { amount: 1000 } },
          { type: "GRANT_KEYWORD", params: { keyword: "Rush" } },
        ],
        appliesTo: [target.instanceId],
      }),
      cardDb,
    );

    expect(list.map((entry) => entry.kind)).toEqual(["POWER_UP", "KEYWORD_GRANTED"]);
    expect(new Set(list.map((entry) => entry.id)).size).toBe(2);
  });

  it("splits an effect that covers both sides into one entry per side", () => {
    const { state, cardDb } = battleState();
    const mine = firstCharacter(state, 0);
    const theirs = firstCharacter(state, 1);
    const list = summaries(
      withEffect(state, {
        modifiers: [{ type: "MODIFY_POWER", params: { amount: -1000 } }],
        appliesTo: [mine.instanceId, theirs.instanceId],
      }),
      cardDb,
    );

    expect(list).toHaveLength(2);
    expect(list.map((entry) => entry.side)).toEqual([0, 1]);
    expect(list[0].affectedInstanceIds).toEqual([mine.instanceId]);
    expect(list[1].affectedInstanceIds).toEqual([theirs.instanceId]);
  });

  it("ignores an effect that covers no card on the field", () => {
    const { state, cardDb } = battleState();
    expect(
      summaries(
        withEffect(state, {
          modifiers: [{ type: "MODIFY_POWER", params: { amount: 1000 } }],
          appliesTo: [state.players[0].hand[0].instanceId],
        }),
        cardDb,
      ),
    ).toEqual([]);
  });
});

describe("OPT-1074 board effect summaries — hidden cards", () => {
  it("names no card for a source in the opponent's hand", () => {
    const { state, cardDb } = battleState();
    const target = firstCharacter(state, 0);
    const hiddenSource = state.players[1].hand[0];
    const withHiddenSource = withEffect(state, {
      sourceCardInstanceId: hiddenSource.instanceId,
      controller: 1,
      modifiers: [{ type: "MODIFY_POWER", params: { amount: -1000 } }],
      appliesTo: [target.instanceId],
    });

    const visible = visibleStateForPlayer(withHiddenSource, cardDb, 0);
    const entries = visible.boardEffects ?? [];
    const entry = entries.find((candidate) => candidate.kind === "POWER_DOWN");
    expect(entry).toBeDefined();
    expect(entry?.source.cardId).toBeNull();
    expect(entry?.source.instanceId).toBeNull();
    expect(entry?.source.originLabel).toBe("Effect");
    expect(entry?.source.controller).toBe(1);
    expect(JSON.stringify(entries)).not.toContain(hiddenSource.cardId);
    expect(JSON.stringify(entries)).not.toContain(hiddenSource.instanceId);
  });

  it("names a source in the receiving player's own hand", () => {
    const { state, cardDb } = battleState();
    const target = firstCharacter(state, 0);
    const ownSource = state.players[0].hand[0];
    const visible = visibleStateForPlayer(
      withEffect(state, {
        sourceCardInstanceId: ownSource.instanceId,
        modifiers: [{ type: "MODIFY_POWER", params: { amount: 1000 } }],
        appliesTo: [target.instanceId],
      }),
      cardDb,
      0,
    );

    const entry = (visible.boardEffects ?? []).find(
      (candidate) => candidate.kind === "POWER_UP",
    );
    expect(entry?.source.cardId).toBe(ownSource.cardId);
  });
});

describe("OPT-1074 board effect summaries — transport", () => {
  it("rides on both player views and the spectator view", () => {
    const { state, cardDb } = battleState();
    const target = firstCharacter(state, 0);
    const withBuff = withEffect(state, {
      modifiers: [{ type: "MODIFY_POWER", params: { amount: 2000 } }],
      appliesTo: [target.instanceId],
    });

    const playerZero = visibleStateForPlayer(withBuff, cardDb, 0);
    const playerOne = visibleStateForPlayer(withBuff, cardDb, 1);
    const spectator = visibleStateForSpectator(withBuff, cardDb);

    for (const view of [playerZero, playerOne, spectator]) {
      const entry = (view.boardEffects ?? []).find(
        (candidate) => candidate.kind === "POWER_UP",
      );
      expect(entry?.affectedInstanceIds).toEqual([target.instanceId]);
      expect(entry?.side).toBe(0);
    }
  });

  it("is absent from stored engine state", () => {
    const { state } = battleState();
    expect(state.boardEffects).toBeUndefined();
  });
});
