import { describe, expect, it } from "vitest";
import {
  WAITING_CHOOSING,
  WAITING_DECIDING,
  waitingModalView,
  waitingPromptKey,
  type WaitingPromptView,
} from "./waiting-prompt";

const view = (extra: Partial<WaitingPromptView>): WaitingPromptView => ({
  respondingPlayer: 1,
  kind: "EFFECT",
  ...extra,
});

const build = (v: WaitingPromptView) =>
  waitingModalView({ view: v, myIndex: 0 });

describe("waitingModalView (Prompt Spec §10)", () => {
  it("an opponent's field card: source, its text and a red Opponent's label", () => {
    const modal = build(
      view({
        source: { cardId: "OP01-016", instanceId: "p1-nami", originLabel: "Character effect", controller: 1 },
        effectText: "[On Play] Draw 1 card.",
      })
    );
    expect(modal).toEqual({
      source: { cardId: "OP01-016" },
      origin: { label: "Opponent's Character effect", opponent: true, cost: false },
      headline: WAITING_CHOOSING,
      effectText: "[On Play] Draw 1 card.",
    });
  });

  it("my own card making the opponent choose keeps my origin label", () => {
    const modal = build(
      view({
        source: { cardId: "OP01-001", instanceId: "p0-leader", originLabel: "Leader effect", controller: 0 },
      })
    );
    expect(modal.origin).toEqual({
      label: "Leader effect",
      opponent: false,
      cost: false,
    });
    expect(modal.headline).toBe(WAITING_CHOOSING);
  });

  it("a played Event reads as its controller's", () => {
    const modal = build(
      view({
        source: { cardId: "OP01-086", instanceId: "p1-event", originLabel: "Event effect", controller: 1 },
      })
    );
    expect(modal.origin.label).toBe("Opponent's Event effect");
    expect(modal.source).toEqual({ cardId: "OP01-086" });
  });

  it("a Life Trigger is a plain Opponent is deciding: no card, no Trigger label", () => {
    const modal = build(view({ kind: "LIFE_TRIGGER" }));
    expect(modal.source).toBeNull();
    expect(modal.headline).toBe(WAITING_DECIDING);
    expect(modal.origin.label).not.toMatch(/trigger/i);
    expect(modal.effectText).toBeUndefined();
  });

  it("a hidden-zone decision shows the headline only", () => {
    const modal = build(view({ kind: "DECISION", faceDownCount: 3 }));
    expect(modal.source).toBeNull();
    expect(modal.effectText).toBeUndefined();
    expect(modal.headline).toBe(WAITING_CHOOSING);
  });

  it("a source with the generic Effect label reads as a card effect", () => {
    const modal = build(
      view({
        source: { cardId: "OP01-086", instanceId: "p1-x", originLabel: "Effect", controller: 1 },
      })
    );
    expect(modal.origin.label).toBe("Opponent's card effect");
  });

  it("a battle choice shows Battle with no card", () => {
    const modal = build(view({ kind: "BATTLE" }));
    expect(modal.source).toBeNull();
    expect(modal.origin.label).toBe("Battle");
  });

  it("keys change with the source so Look at board resets per prompt", () => {
    expect(waitingPromptKey(view({ kind: "LIFE_TRIGGER" }))).not.toBe(
      waitingPromptKey(
        view({ source: { cardId: "OP01-016", instanceId: "p1-nami", originLabel: "Character effect", controller: 1 } })
      )
    );
  });

  it("two prompts in a row from the same source get different keys", () => {
    const source = { cardId: "OP01-016", instanceId: "p1-nami", originLabel: "Character effect" as const, controller: 1 as const };
    expect(waitingPromptKey(view({ source, promptId: "a" }))).not.toBe(
      waitingPromptKey(view({ source, promptId: "b" }))
    );
  });
});
