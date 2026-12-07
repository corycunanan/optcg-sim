/**
 * OPT-1080 — an optional effect whose first cost is a pick opens on that pick
 * (docs/design/PROMPT-SPEC.md §4 and §6.4). The old "Use this effect?" step
 * in front of it is gone; Skip on the cost pick declines the effect
 * (rule 8-3-1-4) and does not use up its [Once Per Turn] (rule 10-2-13).
 *
 * A cost with nothing to pick — rest this card, DON!! ×N rested, trash this
 * card — is paid on activation, so the yes/no step stays and is the effect's
 * only prompt.
 *
 * Clause table
 * | Cost shape | First prompt | Skip | Test |
 * |---|---|---|---|
 * | TRASH_FROM_HAND 1 | SELECT_TARGET over the hand, skipDeclinesEffect | effect not activated, nothing trashed | "a hand-trash cost" |
 * | REST_DON ANY_NUMBER (OP13-001 shape) | PLAYER_CHOICE over the amounts, skipDeclinesEffect | effect not activated, DON!! stay active | "a DON!! cost" |
 * | REST_SELF (nothing to pick) | OPTIONAL_EFFECT | unchanged | "a cost with nothing to pick" |
 * | PLACE_FROM_TRASH_TO_DECK N of N (opens on ARRANGE_TOP_CARDS, no Skip) | OPTIONAL_EFFECT | unchanged | "a prompt with no Skip" |
 * | TRASH_FROM_HAND 1 on a [Once Per Turn] block | SELECT_TARGET | the effect can be activated again | "[Once Per Turn]" |
 */
import { describe, expect, it } from "vitest";
import type { Cost, EffectBlock } from "../engine/effect-types.js";
import { costOpensWithPick, withSkipDeclinesEffect } from "../engine/effect-resolver/cost-handler.js";
import { rig, synSchema, type Rig } from "./opt-960-rig.js";
import { openOptionalEffectOnCostPick } from "../session/optional-cost-opening.js";

const P0 = 0 as const;

function activateBlock(costs: Cost[], opts: { oncePerTurn?: boolean } = {}): EffectBlock {
  return {
    id: "opt1080_activate",
    category: "activate",
    trigger: { keyword: "ACTIVATE_MAIN" },
    costs,
    actions: [{ type: "DRAW", params: { amount: 1 } }],
    flags: { optional: true, ...(opts.oncePerTurn ? { once_per_turn: true } : {}) },
  } as EffectBlock;
}

/** A Character on the field whose [Activate: Main] block carries `costs`. */
function setup(costs: Cost[], opts: { oncePerTurn?: boolean; hand?: number } = {}) {
  const r: Rig = rig();
  r.deck(P0, 10);
  const block = activateBlock(costs, opts);
  const source = r.put("opt1080-source", P0, "CHARACTER", {
    schema: synSchema("opt1080-source", [block]),
  });
  for (let i = 0; i < (opts.hand ?? 0); i++) r.put(`opt1080-hand-${i}`, P0, "HAND");
  return { r, source, block };
}

/** Activate as the live session does: the engine's yes/no step is answered for the player when the first cost is a pick. */
const activate = (r: Rig, sourceId: string, effectId = "opt1080_activate") => {
  r.act({ type: "ACTIVATE_EFFECT", cardInstanceId: sourceId, effectId });
  r.state = openOptionalEffectOnCostPick(r.state, r.db, { drainPregame: (s) => s, advanceStartOfTurn: (s) => s });
};

describe("OPT-1080: the cost pick is the activation step", () => {
  it("a hand-trash cost opens the effect, with no yes/no step in front of it", () => {
    const { r, source } = setup([{ type: "TRASH_FROM_HAND", amount: 1 }], { hand: 2 });

    activate(r, source.instanceId);

    expect(r.promptType()).toBe("SELECT_TARGET");
    const options = r.state.pendingPrompt!.options;
    if (options.promptType !== "SELECT_TARGET") throw new Error("expected a cost pick");
    expect(options.validTargets).toHaveLength(2);
    // The frame owns the fact; the mark is added when the prompt is sent.
    expect(r.state.effectStack.at(-1)?.costDeclineAbandonsEffect).toBe(true);
    const sent = withSkipDeclinesEffect(r.state, r.state.pendingPrompt!).options;
    if (sent.promptType !== "SELECT_TARGET") throw new Error("expected a cost pick");
    expect(sent.skipDeclinesEffect).toBe(true);
    // Nothing is paid and nothing is drawn until the pick is confirmed.
    expect(r.state.players[P0].hand).toHaveLength(2);
    expect(r.state.players[P0].trash).toHaveLength(0);
  });

  it("confirming the pick pays the cost and runs the effect", () => {
    const { r, source } = setup([{ type: "TRASH_FROM_HAND", amount: 1 }], { hand: 2 });
    const deckBefore = r.state.players[P0].deck.length;

    activate(r, source.instanceId);
    const options = r.state.pendingPrompt!.options;
    if (options.promptType !== "SELECT_TARGET") throw new Error("expected a cost pick");
    r.select([options.validTargets[0]]);

    expect(r.state.pendingPrompt).toBeNull();
    expect(r.state.players[P0].trash).toHaveLength(1);
    // One card trashed as the cost, one drawn by the effect.
    expect(r.state.players[P0].hand).toHaveLength(2);
    expect(r.state.players[P0].deck).toHaveLength(deckBefore - 1);
  });

  it("Skip on the cost pick declines the effect and pays nothing", () => {
    const { r, source } = setup([{ type: "TRASH_FROM_HAND", amount: 1 }], { hand: 2 });
    const deckBefore = r.state.players[P0].deck.length;

    activate(r, source.instanceId);
    expect(r.promptType()).toBe("SELECT_TARGET");
    r.act({ type: "PASS" });

    expect(r.state.pendingPrompt).toBeNull();
    expect(r.state.effectStack).toHaveLength(0);
    expect(r.state.players[P0].hand).toHaveLength(2);
    expect(r.state.players[P0].trash).toHaveLength(0);
    expect(r.state.players[P0].deck).toHaveLength(deckBefore);
  });

  it("Skip on the pick leaves the same game as declining the engine's yes/no step", () => {
    const viaPick = setup([{ type: "TRASH_FROM_HAND", amount: 1 }], { hand: 2 });
    activate(viaPick.r, viaPick.source.instanceId);
    viaPick.r.act({ type: "PASS" });

    const viaYesNo = setup([{ type: "TRASH_FROM_HAND", amount: 1 }], { hand: 2 });
    viaYesNo.r.act({ type: "ACTIVATE_EFFECT", cardInstanceId: viaYesNo.source.instanceId, effectId: "opt1080_activate" });
    viaYesNo.r.decline();

    const strip = (state: typeof viaPick.r.state) => ({
      players: state.players,
      effectStack: state.effectStack,
      oncePerTurnUsed: state.turn.oncePerTurnUsed,
      actions: state.turn.actionsPerformedThisTurn.map((a) => a.actionType),
      events: state.eventLog.map((e) => e.type),
    });
    expect(strip(viaPick.r.state)).toEqual(strip(viaYesNo.r.state));
  });

  it("a DON!! cost opens on the amount pick (OP13-001 shape)", () => {
    const { r, source } = setup([{ type: "REST_DON", amount: "ANY_NUMBER" } as Cost]);
    r.state.players[P0].donCostArea = [
      { instanceId: "don-a", state: "ACTIVE", attachedTo: null },
      { instanceId: "don-b", state: "ACTIVE", attachedTo: null },
    ] as never;

    activate(r, source.instanceId);

    expect(r.promptType()).toBe("PLAYER_CHOICE");
    const options = r.state.pendingPrompt!.options;
    if (options.promptType !== "PLAYER_CHOICE") throw new Error("expected an amount pick");
    expect(r.state.effectStack.at(-1)?.costDeclineAbandonsEffect).toBe(true);
    const sent = withSkipDeclinesEffect(r.state, r.state.pendingPrompt!).options;
    if (sent.promptType !== "PLAYER_CHOICE") throw new Error("expected an amount pick");
    expect(sent.skipDeclinesEffect).toBe(true);

    r.act({ type: "PASS" });
    expect(r.state.pendingPrompt).toBeNull();
    expect(r.state.players[P0].donCostArea.every((don) => don.state === "ACTIVE")).toBe(true);
  });

  it("a cost with nothing to pick keeps the yes/no step as its only prompt", () => {
    const { r, source } = setup([{ type: "REST_SELF" } as Cost]);

    activate(r, source.instanceId);

    expect(r.promptType()).toBe("OPTIONAL_EFFECT");
    expect(r.state.effectStack.at(-1)?.costDeclineAbandonsEffect).toBeUndefined();
    r.accept();
    expect(r.state.pendingPrompt).toBeNull();
  });

  it("a cost that opens on a prompt with no Skip keeps the yes/no step", () => {
    // PLACE_FROM_TRASH_TO_DECK at exactly N of N opens on the order of the
    // placed cards (ARRANGE_TOP_CARDS), which has no way to decline.
    const { r, source } = setup([{ type: "PLACE_FROM_TRASH_TO_DECK", amount: 2 }]);
    r.put("opt1080-trash-0", P0, "TRASH");
    r.put("opt1080-trash-1", P0, "TRASH");

    activate(r, source.instanceId);

    expect(r.promptType()).toBe("OPTIONAL_EFFECT");
    expect(r.state.effectStack.at(-1)?.costDeclineAbandonsEffect).toBeUndefined();
    r.accept();
    expect(r.promptType()).toBe("ARRANGE_TOP_CARDS");
  });

  it("declining at the cost pick leaves a [Once Per Turn] unused (rule 10-2-13)", () => {
    const { r, source } = setup([{ type: "TRASH_FROM_HAND", amount: 1 }], {
      hand: 2,
      oncePerTurn: true,
    });

    activate(r, source.instanceId);
    expect(r.promptType()).toBe("SELECT_TARGET");
    r.act({ type: "PASS" });
    expect(r.state.pendingPrompt).toBeNull();

    // The same effect can be activated again this turn.
    activate(r, source.instanceId);
    expect(r.promptType()).toBe("SELECT_TARGET");
    const options = r.state.pendingPrompt!.options;
    if (options.promptType !== "SELECT_TARGET") throw new Error("expected a cost pick");
    r.select([options.validTargets[0]]);
    expect(r.state.pendingPrompt).toBeNull();
    expect(r.state.players[P0].trash).toHaveLength(1);
  });
});

describe("OPT-1080: costOpensWithPick", () => {
  it("is true only for a cost that is certain to ask the player something", () => {
    expect(costOpensWithPick({ type: "TRASH_FROM_HAND", amount: 1 } as Cost)).toBe(true);
    expect(costOpensWithPick({ type: "KO_OWN_CHARACTER", amount: 1 } as Cost)).toBe(true);
    expect(costOpensWithPick({ type: "REST_DON", amount: "ANY_NUMBER" } as Cost)).toBe(true);

    // Nothing to pick: these are paid on activation.
    expect(costOpensWithPick({ type: "REST_SELF" } as Cost)).toBe(false);
    expect(costOpensWithPick({ type: "TRASH_SELF" } as Cost)).toBe(false);
    expect(costOpensWithPick({ type: "DON_MINUS", amount: 2 } as Cost)).toBe(false);
    expect(costOpensWithPick({ type: "REST_DON", amount: 2 } as Cost)).toBe(false);
    expect(costOpensWithPick({ type: "MILL", amount: 2 } as Cost)).toBe(false);

    // May collapse to a single fixed option, so no prompt is guaranteed.
    expect(costOpensWithPick({ type: "CHOOSE_ONE_COST", options: [] } as unknown as Cost)).toBe(false);
  });
});
