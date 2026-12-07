/**
 * OPT-1107 (wire) — a SELECT_TARGET that picks who receives DON!! carries
 * giveDon { amount, donState }, derived when the prompt is sent, so the client
 * can offer dragging DON!! onto a recipient (PROMPT-SPEC §8).
 */
import { describe, expect, it } from "vitest";
import type { Cost, EffectBlock } from "../engine/effect-types.js";
import type { GameState } from "../types.js";
import { withGiveDonDetail } from "../engine/give-don-view.js";
import { filterPromptOptionsForPlayer } from "../engine/visibility.js";
import { rig, synSchema } from "./opt-960-rig.js";

const P0 = 0 as const;

function setup(block: EffectBlock) {
  const r = rig();
  r.deck(P0, 10);
  const source = r.put("opt1107-source", P0, "CHARACTER", { schema: synSchema("opt1107-source", [block]) });
  r.put("opt1107-ally", P0, "CHARACTER");
  r.state.players[P0].donCostArea = Array.from({ length: 4 }, (_, i) => ({
    instanceId: `don-${i}`, state: "ACTIVE" as const, attachedTo: null,
  })) as never;
  r.act({ type: "ACTIVATE_EFFECT", cardInstanceId: source.instanceId, effectId: block.id });
  return r;
}

const sent = (state: GameState) => withGiveDonDetail(state, state.pendingPrompt!).options;

describe("OPT-1107 giveDon on recipient picks", () => {
  it("a GIVE_DON action sends its amount and DON!! state", () => {
    const r = setup({
      id: "give", category: "activate", trigger: { keyword: "ACTIVATE_MAIN" },
      actions: [{ type: "GIVE_DON", target: { type: "LEADER_OR_CHARACTER", controller: "SELF", count: { up_to: 1 } }, params: { amount: 2, don_state: "RESTED" } }],
    } as EffectBlock);
    expect(r.promptType()).toBe("SELECT_TARGET");
    const options = sent(r.state);
    if (options.promptType !== "SELECT_TARGET") throw new Error("expected a recipient pick");
    expect(options.giveDon).toEqual({ amount: 2, donState: "RESTED" });
    // It survives the responder's visibility filter.
    expect((filterPromptOptionsForPlayer(options) as typeof options).giveDon).toEqual({ amount: 2, donState: "RESTED" });
    // Transport-only: the stored prompt does not carry it.
    expect((r.state.pendingPrompt!.options as { giveDon?: unknown }).giveDon).toBeUndefined();
  });

  it("a GIVE_DON cost sends 1 active DON!! per recipient", () => {
    const r = setup({
      id: "give_cost", category: "activate", trigger: { keyword: "ACTIVATE_MAIN" },
      costs: [{ type: "GIVE_DON", amount: 1, target: { type: "LEADER_OR_CHARACTER", controller: "SELF", count: { exact: 1 } } } as Cost],
      actions: [{ type: "DRAW", params: { amount: 1 } }],
      flags: { optional: true },
    } as EffectBlock);
    if (r.promptType() === "OPTIONAL_EFFECT") r.accept();
    expect(r.promptType()).toBe("SELECT_TARGET");
    const options = sent(r.state);
    if (options.promptType !== "SELECT_TARGET") throw new Error("expected a recipient pick");
    expect(options.giveDon).toEqual({ amount: 1, donState: "ACTIVE" });
  });

  it("a legacy DON!! identity pick (marker in validTargets) carries nothing", () => {
    const r = setup({
      id: "give_legacy", category: "activate", trigger: { keyword: "ACTIVATE_MAIN" },
      actions: [{ type: "GIVE_DON", target: { type: "LEADER_OR_CHARACTER", controller: "SELF", count: { up_to: 1 } }, params: { amount: 1 } }],
    } as EffectBlock);
    const top = r.state.effectStack.at(-1)!;
    // A save from before giveDonIdentity: the frame names the pick by marker.
    r.state = {
      ...r.state,
      effectStack: [...r.state.effectStack.slice(0, -1), { ...top, validTargets: ["give-don-identity:0:opt1107-ally", ...top.validTargets] }],
    };
    const options = sent(r.state);
    if (options.promptType !== "SELECT_TARGET") throw new Error("expected a target pick");
    expect(options.giveDon).toBeUndefined();
  });

  it("other target picks carry nothing", () => {
    const r = setup({
      id: "ko", category: "activate", trigger: { keyword: "ACTIVATE_MAIN" },
      actions: [{ type: "MODIFY_POWER", target: { type: "LEADER_OR_CHARACTER", controller: "SELF", count: { up_to: 1 } }, params: { amount: 1000 }, duration: { type: "THIS_TURN" } }],
    } as EffectBlock);
    expect(r.promptType()).toBe("SELECT_TARGET");
    const options = sent(r.state);
    if (options.promptType !== "SELECT_TARGET") throw new Error("expected a target pick");
    expect(options.giveDon).toBeUndefined();
  });
});
