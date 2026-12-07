import { describe, expect, it } from "vitest";
import type { CardDb, CardInstance, PlayerState } from "@shared/game-types";
import {
  WAITING_CHOOSING,
  WAITING_DECIDING,
  waitingModalView,
  waitingPromptKey,
  type WaitingPromptView,
} from "./waiting-prompt";

const cardDb = {
  "OP01-001": { id: "OP01-001", name: "Zoro", type: "Leader" },
  "OP01-016": { id: "OP01-016", name: "Nami", type: "Character" },
  "OP01-086": { id: "OP01-086", name: "Overheat", type: "Event" },
} as unknown as CardDb;

const instance = (instanceId: string, cardId: string, controller: 0 | 1) =>
  ({ instanceId, cardId, controller, owner: controller }) as CardInstance;

const player = (cards: Partial<PlayerState>): PlayerState =>
  ({
    leader: null,
    characters: [],
    stage: null,
    hand: [],
    trash: [],
    life: [],
    removedFromGame: [],
    ...cards,
  }) as unknown as PlayerState;

const me = player({ leader: instance("p0-leader", "OP01-001", 0) });
const opp = player({ characters: [instance("p1-nami", "OP01-016", 1)] });

const view = (extra: Partial<WaitingPromptView>): WaitingPromptView => ({
  respondingPlayer: 1,
  kind: "EFFECT",
  ...extra,
});

const build = (v: WaitingPromptView) =>
  waitingModalView({ view: v, cardDb, myIndex: 0, me, opp });

describe("waitingModalView (Prompt Spec §10)", () => {
  it("an opponent's field card: source, its text and a red Opponent's label", () => {
    const modal = build(
      view({
        source: { cardId: "OP01-016", instanceId: "p1-nami", zone: "CHARACTER" },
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
        source: { cardId: "OP01-001", instanceId: "p0-leader", zone: "LEADER" },
      })
    );
    expect(modal.origin).toEqual({
      label: "Leader effect",
      opponent: false,
      cost: false,
    });
    expect(modal.headline).toBe(WAITING_CHOOSING);
  });

  it("a played Event in the trash reads as the responding player's", () => {
    const modal = build(
      view({ source: { cardId: "OP01-086", zone: "TRASH" } })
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

  it("a battle choice shows Battle with no card", () => {
    const modal = build(view({ kind: "BATTLE" }));
    expect(modal.source).toBeNull();
    expect(modal.origin.label).toBe("Battle");
  });

  it("keys change with the source so Look at board resets per prompt", () => {
    expect(waitingPromptKey(view({ kind: "LIFE_TRIGGER" }))).not.toBe(
      waitingPromptKey(
        view({ source: { cardId: "OP01-016", instanceId: "p1-nami", zone: "CHARACTER" } })
      )
    );
  });
});
