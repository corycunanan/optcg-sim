import { describe, expect, it } from "vitest";
import type {
  CardInstance,
  DonInstance,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import { giveDonDrag, isGiveDonDragPrompt } from "./give-don-drag";
import { isPromptAnsweredByDrag } from "./prompt-commit";

function card(instanceId: string): CardInstance {
  return {
    instanceId,
    cardId: "OP01-001",
    zone: "CHARACTER",
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: 0,
    owner: 0,
  };
}

function don(instanceId: string, state: DonInstance["state"], attachedTo: string | null = null): DonInstance {
  return { instanceId, state, attachedTo };
}

const me = {
  leader: card("leader"),
  characters: [card("c1"), null, card("c2"), null, null],
  donCostArea: [
    don("a1", "ACTIVE"),
    don("a2", "ACTIVE"),
    don("r1", "RESTED"),
  ],
} as unknown as PlayerState;

function givePrompt(overrides: Record<string, unknown> = {}): PromptOptions {
  return {
    promptType: "SELECT_TARGET",
    cards: [],
    validTargets: ["leader", "c1", "opp-c1"],
    effectDescription: "Give up to 1 rested DON!! card to your Leader or 1 of your Characters.",
    countMin: 0,
    countMax: 1,
    ctaLabel: "Confirm",
    giveDon: { amount: 1, donState: "RESTED" },
    ...overrides,
  } as PromptOptions;
}

describe("giveDonDrag (OPT-1121)", () => {
  it("offers the named state's cost-area DON!! and the player's own recipients", () => {
    const drag = giveDonDrag(givePrompt(), me);

    expect(drag?.donState).toBe("RESTED");
    expect([...(drag?.donIds ?? [])]).toEqual(["r1"]);
    expect([...(drag?.recipientIds ?? [])]).toEqual(["leader", "c1"]);
  });

  it("offers active DON!! for an active give", () => {
    const drag = giveDonDrag(
      givePrompt({ giveDon: { amount: 1, donState: "ACTIVE" } }),
      me,
    );
    expect([...(drag?.donIds ?? [])]).toEqual(["a1", "a2"]);
  });

  it("stays click-only for 2 or more DON!!, several recipients or no give", () => {
    expect(giveDonDrag(givePrompt({ giveDon: { amount: 2, donState: "ACTIVE" } }), me)).toBeNull();
    expect(giveDonDrag(givePrompt({ countMax: 2 }), me)).toBeNull();
    expect(giveDonDrag(givePrompt({ giveDon: undefined }), me)).toBeNull();
    expect(isGiveDonDragPrompt({ promptType: "REDISTRIBUTE_DON" } as PromptOptions)).toBe(false);
  });

  it("offers no drag without a DON!! of the state or an own recipient", () => {
    const noRested = {
      ...me,
      donCostArea: [don("a1", "ACTIVE"), don("r9", "RESTED", "c1")],
    } as PlayerState;
    expect(giveDonDrag(givePrompt(), noRested)).toBeNull();
    expect(giveDonDrag(givePrompt({ validTargets: ["opp-c1"] }), me)).toBeNull();
    expect(giveDonDrag(givePrompt(), null)).toBeNull();
  });

  it("keeps the drag layer on for a give pick a drag can answer", () => {
    expect(isPromptAnsweredByDrag(givePrompt())).toBe(true);
    expect(
      isPromptAnsweredByDrag(givePrompt({ giveDon: { amount: 2, donState: "ACTIVE" } })),
    ).toBe(false);
    expect(isPromptAnsweredByDrag(givePrompt({ giveDon: undefined }))).toBe(false);
  });
});
