/**
 * OPT-1124 — the "Activate an effect?" eyebrow names every triggering event
 * in the copy doc's table. OPT-1125 — mid-effect "you may", replacement and
 * two-button instruction prompts get the copy doc's headlines.
 */
import { describe, expect, it } from "vitest";
import type { EffectStackFrame, PendingGameEvent, PendingPromptState, QueuedTrigger } from "../types.js";
import type { EffectBlock } from "../engine/effect-types.js";
import { eventLabelFor } from "../engine/trigger-order-view.js";
import {
  instructionHeadline,
  optionalClauseHeadline,
  replacementHeadline,
  withPromptCopy,
} from "../engine/prompt-copy.js";
import { rig, synSchema } from "./opt-960-rig.js";

const block = { id: "b", category: "auto", trigger: { keyword: "ON_PLAY" }, actions: [] } as unknown as EffectBlock;

function labelOf(
  event: Partial<PendingGameEvent> & { type: string },
  options: { responder?: 0 | 1; setup?: (r: ReturnType<typeof rig>) => void } = {},
) {
  const r = rig();
  options.setup?.(r);
  const trigger: QueuedTrigger = {
    sourceCardInstanceId: "x",
    controller: 0,
    effectBlock: block,
    triggeringEvent: { playerIndex: 0, payload: {}, ...event } as PendingGameEvent,
  };
  return eventLabelFor(r.state, trigger, options.responder ?? 0, r.db);
}

describe("OPT-1124: trigger-order eyebrow", () => {
  it("names turn, DON!!, damage, draw and Life events from the responder's side", () => {
    expect(labelOf({ type: "TURN_ENDED" })).toBe("End of your turn");
    expect(labelOf({ type: "TURN_ENDED" }, { responder: 1 })).toBe("End of your opponent's turn");
    expect(labelOf({ type: "TURN_STARTED" })).toBe("Start of your turn");
    expect(labelOf({ type: "DON_DETACHED", payload: { count: 1, to: "DON_DECK" } } as never)).toBe(
      "DON!! returned to your DON!! deck",
    );
    expect(labelOf({ type: "DON_DETACHED", payload: { to: "COST_AREA" } } as never)).toBeUndefined();
    expect(labelOf({ type: "DAMAGE_DEALT", playerIndex: 1, payload: { amount: 1, damagedPlayerIndex: 0 } } as never)).toBe(
      "You took damage",
    );
    expect(labelOf({ type: "DAMAGE_DEALT", playerIndex: 0, payload: { amount: 1, damagedPlayerIndex: 1 } } as never)).toBe(
      "Your opponent took damage",
    );
    expect(labelOf({ type: "DRAW_OUTSIDE_DRAW_PHASE", payload: { count: 1 } } as never)).toBe("You drew a card");
    expect(labelOf({ type: "DRAW_OUTSIDE_DRAW_PHASE", playerIndex: 1, payload: { count: 2 } } as never)).toBe(
      "Your opponent drew 2 cards",
    );
    expect(labelOf({ type: "LIFE_COUNT_BECOMES_ZERO" })).toBe("Your Life reached 0");
    expect(labelOf({ type: "LIFE_COUNT_BECOMES_ZERO", playerIndex: 1 })).toBe("Your opponent's Life reached 0");
    expect(labelOf({ type: "CARD_REMOVED_FROM_LIFE", payload: { cardInstanceId: "l" } } as never)).toBe(
      "A Life card was removed",
    );
    expect(labelOf({ type: "TRIGGER_ACTIVATED", payload: { cardId: "c" } } as never)).toBe("A [Trigger] was activated");
    expect(labelOf({ type: "END_OF_BATTLE" })).toBe("End of battle");
  });

  it("never names a card trashed from hand or a Life card added to hand", () => {
    const r = { setup: (rg: ReturnType<typeof rig>) => void rg.put("opt1124-secret", 0, "TRASH") };
    expect(
      labelOf(
        { type: "CARD_TRASHED", payload: { from: "HAND", count: 1, cardId: "opt1124-secret", reason: "effect" } } as never,
        r,
      ),
    ).toBe("A card was trashed from your hand");
    expect(
      labelOf({ type: "CARD_ADDED_TO_HAND_FROM_LIFE", playerIndex: 1, payload: { cardId: "opt1124-secret" } } as never, r),
    ).toBe("A Life card was added to your opponent's hand");
  });

  it("names the public card of block, rest, battle, give, return and leave events", () => {
    let id = "";
    const setup = (r: ReturnType<typeof rig>) => {
      id = r.put("opt1124-zoro", 0, "CHARACTER", { schema: synSchema("opt1124-zoro", [], "Character") }).instanceId;
      r.db.set("opt1124-zoro", { ...r.db.get("opt1124-zoro")!, name: "Zoro" });
      r.db.set("opt1124-event", { ...r.db.get("opt1124-zoro")!, id: "opt1124-event", name: "Gum-Gum Pistol" });
    };
    expect(labelOf({ type: "BLOCK_DECLARED" }, { setup })).toBeUndefined();
    const withId = (event: { type: string; payload: Record<string, unknown> }) => {
      const r = rig();
      setup(r);
      const payload = Object.fromEntries(Object.entries(event.payload).map(([k, v]) => [k, v === "__id__" ? id : v]));
      return eventLabelFor(
        r.state,
        { sourceCardInstanceId: "x", controller: 0, effectBlock: block, triggeringEvent: { type: event.type, playerIndex: 0, payload } as never },
        0,
        r.db,
      );
    };
    expect(withId({ type: "BLOCK_DECLARED", payload: { blockerInstanceId: "__id__" } })).toBe("Zoro blocked");
    expect(withId({ type: "CARD_STATE_CHANGED", payload: { targetInstanceId: "__id__", newState: "RESTED" } })).toBe("Zoro was rested");
    expect(withId({ type: "CARD_STATE_CHANGED", payload: { targetInstanceId: "__id__", newState: "ACTIVE" } })).toBeUndefined();
    expect(withId({ type: "COMBAT_VICTORY", payload: { cardInstanceId: "__id__" } })).toBe("Zoro won its battle");
    expect(withId({ type: "CHARACTER_BATTLES", payload: { cardInstanceId: "__id__" } })).toBe("Zoro battled");
    expect(withId({ type: "DON_GIVEN_TO_CARD", payload: { targetInstanceId: "__id__", count: 1 } })).toBe("DON!! was given to Zoro");
    expect(withId({ type: "CARD_RETURNED_TO_HAND", payload: { cardId: "opt1124-zoro", sourceZone: "CHARACTER" } })).toBe(
      "Zoro returned to hand",
    );
    expect(withId({ type: "CARD_TRASHED", payload: { cardId: "opt1124-zoro", sourceZone: "CHARACTER", reason: "effect" } })).toBe(
      "Zoro left the field",
    );
    expect(withId({ type: "CARD_RETURNED_TO_DECK", payload: { cardId: "opt1124-zoro", sourceZone: "CHARACTER" } })).toBe(
      "Zoro left the field",
    );
    expect(withId({ type: "EVENT_ACTIVATED_FROM_HAND", payload: { cardId: "opt1124-event", cardInstanceId: "e" } })).toBe(
      "You activated Gum-Gum Pistol",
    );
  });

  it("leaves an event the table does not cover to the client's fallback", () => {
    expect(labelOf({ type: "DECK_SHUFFLED" })).toBeUndefined();
  });
});

describe("OPT-1125: headlines from the copy doc", () => {
  it("words a mid-effect \"you may\" clause as a question", () => {
    expect(optionalClauseHeadline("Then, you may add 1 card from the top of your Life cards to your hand.")).toBe(
      "Add 1 card from the top of your Life cards to your hand?",
    );
    expect(optionalClauseHeadline("you may K.O. up to 1 of your opponent's Characters with a cost of 3 or less.")).toBe(
      "K.O. up to 1 of your opponent's Characters with a cost of 3 or less?",
    );
    // Not one clause: a cost, a second sentence, or the generic fallback.
    expect(optionalClauseHeadline("[On Play] You may trash 1 card from your hand: Draw 2 cards.")).toBeUndefined();
    expect(optionalClauseHeadline("You may draw 1 card. Then, you may trash 1 card.")).toBeUndefined();
    expect(optionalClauseHeadline("You may resolve this effect.")).toBeUndefined();
  });

  it("words a replacement as what it would do instead", () => {
    expect(
      replacementHeadline("[Opponent's Turn] If this Character would be K.O.'d, you may trash 1 card from your hand instead."),
    ).toBe("Trash 1 card from your hand instead?");
    expect(replacementHeadline("If your Leader would be K.O.'d, you may DON!! −1 instead.")).toBe("DON!! −1 instead?");
    expect(replacementHeadline("[On Play] Draw 1 card.")).toBeUndefined();
  });

  it("maps the engine's two-button instructions to the copy doc", () => {
    expect(instructionHeadline("Choose top or bottom of your Life cards to add to your hand")).toBe(
      "Add your top or bottom Life card to your hand",
    );
    expect(instructionHeadline("Choose top or bottom of your Life cards to trash")).toBe("Trash your top or bottom Life card");
    expect(instructionHeadline("Choose top or bottom of your deck for the placed cards")).toBe(
      "Place them at the top or bottom of your deck",
    );
    expect(instructionHeadline("Play Nami as Active or Rested?")).toBe("Play Nami active or rested?");
    expect(instructionHeadline("[On Play] Draw 1 card.")).toBeUndefined();
  });

  it("tells a whole optional effect, a paused action and a replacement apart by their frame", () => {
    const r = rig();
    const source = r.put("opt1125-src", 0, "CHARACTER");
    const frame = (id: string, extra: Partial<EffectStackFrame>): EffectStackFrame =>
      ({
        id,
        sourceCardInstanceId: source.instanceId,
        controller: 0,
        phase: "AWAITING_OPTIONAL_RESPONSE",
        effectBlock: block,
        pausedAction: null,
        remainingActions: [],
        resultRefs: [],
        costs: [],
        costsPaid: true,
        ...extra,
      }) as unknown as EffectStackFrame;
    r.state = {
      ...r.state,
      effectStack: [
        frame("whole", {}),
        frame("paused", { pausedAction: { type: "DRAW", optional: true, params: { amount: 1 } } as never }),
        frame("repl", { replacement: { effectId: "e", targetInstanceId: source.instanceId, event: "WOULD_BE_KO" } as never }),
      ],
    };
    const headline = (resumeContext: string, effectDescription: string) =>
      withPromptCopy(
        r.state,
        {
          options: { promptType: "OPTIONAL_EFFECT", effectDescription, cards: [source] },
          respondingPlayer: 0,
          resumeContext,
        } as PendingPromptState,
        r.db,
      ).options.headline;
    expect(headline("whole", "[On Play] You may draw 1 card.")).toBe("Activate this effect?");
    expect(headline("paused", "Then, you may draw 1 card.")).toBe("Draw 1 card?");
    expect(headline("repl", "If this Character would be K.O.'d, you may rest this Character instead.")).toBe(
      "Rest this Character instead?",
    );
  });
});
