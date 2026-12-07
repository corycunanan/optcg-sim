/**
 * OPT-1108 — per-effect details on the trigger-order prompt, for the
 * "Activate an effect?" row (docs/design/PROMPT-SPEC.md §6.5).
 *
 * The prompt is built by the engine's own `buildTriggerSelectionPrompt`, and
 * the view is derived from its frame the way `session/transport.ts` derives it
 * when the prompt is sent.
 */
import { describe, expect, it } from "vitest";
import type { EffectBlock } from "../engine/effect-types.js";
import type { PendingGameEvent, QueuedTrigger } from "../types.js";
import { buildTriggerSelectionPrompt } from "../engine/trigger-ordering.js";
import { buildTriggerOrderView, withTriggerOrderView } from "../engine/trigger-order-view.js";
import { rig, synSchema, type Rig } from "./opt-960-rig.js";

const P0 = 0 as const;

const block = (id: string, opts: { optional?: boolean; cost?: boolean } = {}): EffectBlock =>
  ({
    id,
    category: "auto",
    trigger: { keyword: "ON_PLAY" },
    ...(opts.cost ? { costs: [{ type: "TRASH_FROM_HAND", amount: 1 }] } : {}),
    actions: [{ type: "DRAW", params: { amount: 1 } }],
    ...(opts.optional ? { flags: { optional: true } } : {}),
  }) as EffectBlock;

function played(cardId: string, instanceId: string): PendingGameEvent {
  return {
    type: "CARD_PLAYED",
    playerIndex: P0,
    payload: { cardId, cardInstanceId: instanceId, zone: "CHARACTER", source: "HAND" },
  } as PendingGameEvent;
}

function trigger(sourceId: string, effectBlock: EffectBlock, event: PendingGameEvent): QueuedTrigger {
  return { sourceCardInstanceId: sourceId, controller: P0, effectBlock, triggeringEvent: event };
}

function prompt(r: Rig, triggers: QueuedTrigger[]) {
  const built = buildTriggerSelectionPrompt(r.state, triggers, [], r.db);
  r.state = { ...built.state, pendingPrompt: built.pendingPrompt! };
  return built.pendingPrompt!;
}

describe("OPT-1108: trigger-order view", () => {
  it("marks a required and an optional effect, and which one has a cost", () => {
    const r = rig();
    const required = block("nami_required");
    const optional = block("robin_optional", { optional: true, cost: true });
    const nami = r.put("opt1108-nami", P0, "CHARACTER", { schema: synSchema("opt1108-nami", [required]) });
    const robin = r.put("opt1108-robin", P0, "CHARACTER", { schema: synSchema("opt1108-robin", [optional]) });
    const event = played("opt1108-nami", nami.instanceId);

    const pending = prompt(r, [trigger(nami.instanceId, required, event), trigger(robin.instanceId, optional, event)]);
    const view = buildTriggerOrderView(r.state, pending, r.db)!;

    expect(view.eventLabel).toBe("opt1108-nami was played");
    expect(view.entries).toHaveLength(2);
    const [first, second] = view.entries;
    expect(first).toMatchObject({
      cardId: "opt1108-nami",
      instanceId: nami.instanceId,
      effectBlockId: "nami_required",
      effectIndex: 0,
      required: true,
      hasCost: false,
      zone: "CHARACTER",
    });
    expect(second).toMatchObject({
      cardId: "opt1108-robin",
      required: false,
      hasCost: true,
      zone: "CHARACTER",
    });
    // Every entry names a real choice on the prompt.
    if (pending.options.promptType !== "PLAYER_CHOICE") throw new Error("expected PLAYER_CHOICE");
    const ids = pending.options.choices.map((choice) => choice.id);
    for (const entry of view.entries) expect(ids).toContain(entry.choiceId);
  });

  it("keeps a source that left the field by card id, with its new zone and no instance id", () => {
    const r = rig();
    const onKo = block("marco_on_ko", { optional: true });
    const marco = r.put("opt1108-marco", P0, "TRASH", { schema: synSchema("opt1108-marco", [onKo]) });
    const other = block("other_required");
    const zoro = r.put("opt1108-zoro", P0, "CHARACTER", { schema: synSchema("opt1108-zoro", [other]) });
    // The trigger still names the field instance the card had before it moved.
    const event = played("opt1108-zoro", zoro.instanceId);
    const gone: QueuedTrigger = {
      ...trigger("old-field-instance", onKo, event),
      sourceSnapshot: { instanceId: "old-field-instance", cardId: "opt1108-marco", controller: P0, effectBlockId: onKo.id },
    };

    const pending = prompt(r, [gone, trigger(zoro.instanceId, other, event)]);
    const marcoEntry = () =>
      buildTriggerOrderView(r.state, pending, r.db)!.entries
        .find((candidate) => candidate.cardId === "opt1108-marco")!;

    // With no record of where it went, the row can only say it is gone.
    expect(marcoEntry().zone).toBe("REMOVED");

    // Its K.O. links the old field instance to the trash instance.
    r.state = {
      ...r.state,
      eventLog: [
        ...r.state.eventLog,
        {
          type: "CARD_KO",
          playerIndex: P0,
          payload: { cardInstanceId: "old-field-instance", newCardInstanceId: marco.instanceId, cardId: "opt1108-marco" },
        } as (typeof r.state.eventLog)[number],
      ],
    };
    const entry = marcoEntry();
    expect(entry).toBeDefined();
    expect(entry.instanceId).toBeUndefined();
    expect(entry.zone).toBe("TRASH");
    expect(marco.zone).toBe("TRASH");
  });

  it("gives each fired effect of one card its own entry and printed line", () => {
    const r = rig();
    const first = block("law_first");
    const second = block("law_second", { optional: true });
    const law = r.put("opt1108-law", P0, "CHARACTER", { schema: synSchema("opt1108-law", [first, second]) });
    const event = played("opt1108-law", law.instanceId);

    const pending = prompt(r, [trigger(law.instanceId, first, event), trigger(law.instanceId, second, event)]);
    const entries = buildTriggerOrderView(r.state, pending, r.db)!.entries;

    expect(entries.map((entry) => entry.effectIndex)).toEqual([0, 1]);
    expect(entries.map((entry) => entry.effectBlockId)).toEqual(["law_first", "law_second"]);
    expect(new Set(entries.map((entry) => entry.choiceId)).size).toBe(2);
  });

  it("leaves out the Done choice and any other prompt", () => {
    const r = rig();
    const a = block("a_optional", { optional: true });
    const b = block("b_optional", { optional: true });
    const usopp = r.put("opt1108-usopp", P0, "CHARACTER", { schema: synSchema("opt1108-usopp", [a, b]) });
    const event = played("opt1108-usopp", usopp.instanceId);

    const pending = prompt(r, [trigger(usopp.instanceId, a, event), trigger(usopp.instanceId, b, event)]);
    if (pending.options.promptType !== "PLAYER_CHOICE") throw new Error("expected PLAYER_CHOICE");
    expect(pending.options.choices.some((choice) => choice.id === "done")).toBe(true);
    expect(buildTriggerOrderView(r.state, pending, r.db)!.entries).toHaveLength(2);

    // A prompt this frame does not own gets nothing.
    const unrelated = { ...pending, resumeContext: "some-other-frame" };
    expect(buildTriggerOrderView(r.state, unrelated, r.db)).toBeUndefined();
  });

  it("attaches the view when sent, without writing it into game state", () => {
    const r = rig();
    const a = block("a_required");
    const b = block("b_required");
    const sanji = r.put("opt1108-sanji", P0, "CHARACTER", { schema: synSchema("opt1108-sanji", [a, b]) });
    const event = played("opt1108-sanji", sanji.instanceId);

    const pending = prompt(r, [trigger(sanji.instanceId, a, event), trigger(sanji.instanceId, b, event)]);
    const sent = withTriggerOrderView(r.state, pending, r.db);

    if (sent.options.promptType !== "PLAYER_CHOICE") throw new Error("expected PLAYER_CHOICE");
    expect(sent.options.triggerOrder?.entries).toHaveLength(2);
    if (r.state.pendingPrompt?.options.promptType !== "PLAYER_CHOICE") throw new Error("expected PLAYER_CHOICE");
    expect(r.state.pendingPrompt.options.triggerOrder).toBeUndefined();
  });
});
