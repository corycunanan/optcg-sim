import { describe, expect, it } from "vitest";
import type {
  CardData,
  CardDb,
  CardInstance,
  SelectTargetPrompt,
} from "@shared/game-types";
import {
  buildTargetSelectionModel,
  isBattlefieldTargetPrompt,
  selectTargetPromptKey,
} from "./target-selection";

function card(
  instanceId: string,
  cardId: string,
  zone: CardInstance["zone"] = "CHARACTER"
): CardInstance {
  return {
    instanceId,
    cardId,
    zone,
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: 0,
    owner: 0,
  };
}

function cardData(id: string, overrides: Partial<CardData> = {}): CardData {
  return {
    id,
    name: id,
    type: "Character",
    color: ["Red"],
    cost: 1,
    power: 1000,
    counter: 1000,
    life: null,
    attribute: [],
    types: [],
    effectText: "",
    triggerText: null,
    keywords: {
      rush: false,
      rushCharacter: false,
      doubleAttack: false,
      banish: false,
      blocker: false,
      trigger: false,
      unblockable: false,
    },
    effectSchema: null,
    imageUrl: null,
    ...overrides,
  };
}

function prompt(
  cards: CardInstance[],
  overrides: Partial<SelectTargetPrompt> = {}
): SelectTargetPrompt {
  return {
    promptType: "SELECT_TARGET",
    cards,
    validTargets: cards.map((candidate) => candidate.instanceId),
    effectDescription: "Choose a target",
    countMin: 1,
    countMax: 1,
    ctaLabel: "Confirm",
    ...overrides,
  };
}

const alpha = card("alpha", "A");
const beta = card("beta", "B");
const gamma = card("gamma", "C");
const cardDb: CardDb = {
  A: cardData("A", { name: "Alpha", cost: 2, color: ["Red"] }),
  B: cardData("B", { name: "Beta", cost: 3, color: ["Blue"] }),
  C: cardData("C", { name: "Alpha", cost: 4, color: ["Red"] }),
};

describe("isBattlefieldTargetPrompt", () => {
  it("routes a prompt in place only when every shown candidate is on the battlefield", () => {
    expect(
      isBattlefieldTargetPrompt(prompt([alpha, beta]), [alpha, beta, gamma])
    ).toBe(true);
    expect(
      isBattlefieldTargetPrompt(prompt([alpha, card("hand", "B", "HAND")]), [
        alpha,
        beta,
        gamma,
      ])
    ).toBe(false);
  });

  it("keeps blind selections in the modal even if their instance IDs match board cards", () => {
    expect(
      isBattlefieldTargetPrompt(prompt([alpha], { blindSelection: true }), [
        alpha,
      ])
    ).toBe(false);
  });
});

describe("selectTargetPromptKey", () => {
  it("changes when count or constraint payload changes", () => {
    const base = prompt([alpha, beta]);
    expect(selectTargetPromptKey(base)).not.toBe(
      selectTargetPromptKey({ ...base, countMax: 2 })
    );
    expect(selectTargetPromptKey(base)).not.toBe(
      selectTargetPromptKey({
        ...base,
        aggregateConstraint: { property: "cost", operator: "<=", value: 4 },
      })
    );
  });
});

describe("buildTargetSelectionModel", () => {
  it("uses eligible, selected, and explained disabled states across the real board", () => {
    const model = buildTargetSelectionModel(
      prompt([alpha, beta]),
      new Set([alpha.instanceId]),
      cardDb,
      [alpha, beta, gamma]
    );

    expect(model.byId.get("alpha")).toEqual({
      selected: true,
      eligible: false,
      disabledReason: null,
      offered: true,
    });
    expect(model.byId.get("beta")?.disabledReason).toBe(
      "Selection limit reached"
    );
    // Still server-offered at the limit; gamma never was.
    expect(model.byId.get("beta")?.offered).toBe(true);
    expect(model.byId.get("gamma")?.disabledReason).toBe("Not a valid target");
    expect(model.byId.get("gamma")?.offered).toBe(false);
    expect(model.canConfirm).toBe(true);
  });

  it("preserves aggregate and uniqueness constraints after each toggle", () => {
    const aggregate = buildTargetSelectionModel(
      prompt([alpha, beta], {
        countMax: 2,
        aggregateConstraint: { property: "cost", operator: "<=", value: 4 },
      }),
      new Set([alpha.instanceId]),
      cardDb
    );
    expect(aggregate.byId.get("beta")?.disabledReason).toBe(
      "Adding this would exceed 4 cost"
    );
    expect(aggregate.aggregateLabel).toBe("Total cost: 2 <= 4");
    expect(aggregate.aggregateTotal).toEqual({
      property: "cost",
      operator: "<=",
      current: 2,
      limit: 4,
      met: true,
    });

    const minimum = buildTargetSelectionModel(
      prompt([alpha, beta], {
        countMax: 2,
        aggregateConstraint: { property: "cost", operator: ">=", value: 4 },
      }),
      new Set([alpha.instanceId]),
      cardDb
    );
    expect(minimum.aggregateTotal?.met).toBe(false);
    expect(minimum.canConfirm).toBe(false);

    const unique = buildTargetSelectionModel(
      prompt([alpha, gamma], {
        countMax: 2,
        uniquenessConstraint: { field: "name" },
      }),
      new Set([alpha.instanceId]),
      cardDb
    );
    expect(unique.byId.get("gamma")?.disabledReason).toBe(
      'Already selected a card named "Alpha"'
    );
  });

  it("allows partial dual-slot selection but requires every slot before confirm", () => {
    const dualPrompt = prompt([alpha, beta], {
      countMin: 2,
      countMax: 2,
      dualTargets: {
        slots: [
          { validIds: [alpha.instanceId], countMin: 1, countMax: 1 },
          { validIds: [beta.instanceId], countMin: 1, countMax: 1 },
        ],
      },
    });
    const partial = buildTargetSelectionModel(
      dualPrompt,
      new Set([alpha.instanceId]),
      cardDb
    );
    expect(partial.byId.get("beta")?.eligible).toBe(true);
    expect(partial.canConfirm).toBe(false);

    const complete = buildTargetSelectionModel(
      dualPrompt,
      new Set([alpha.instanceId, beta.instanceId]),
      cardDb
    );
    expect(complete.canConfirm).toBe(true);
  });
});

describe("mixed Character + DON!! pools (OPT-792)", () => {
  const donA = { instanceId: "don-a", state: "ACTIVE" as const, attachedTo: null };
  const donB = { instanceId: "don-b", state: "ACTIVE" as const, attachedTo: null };
  const donRested = { instanceId: "don-r", state: "RESTED" as const, attachedTo: null };
  const displayDon = [donA, donB, donRested];
  const mixed = prompt([alpha, beta], {
    validTargets: [alpha.instanceId, beta.instanceId, donA.instanceId, donB.instanceId],
    countMin: 0,
    countMax: 2,
  });

  it("treats DON!!-only and mixed prompts as battlefield prompts", () => {
    expect(isBattlefieldTargetPrompt(mixed, [alpha, beta], displayDon)).toBe(true);
    expect(
      isBattlefieldTargetPrompt(
        prompt([], { validTargets: [donA.instanceId] }),
        [alpha],
        displayDon
      )
    ).toBe(true);
    // DON!! ids the board does not render keep the old empty-cards rule.
    expect(
      isBattlefieldTargetPrompt(prompt([], { validTargets: ["elsewhere"] }), [alpha], displayDon)
    ).toBe(false);
  });

  it("counts Characters and DON!! against one shared maximum", () => {
    const model = buildTargetSelectionModel(
      mixed,
      new Set([alpha.instanceId, donA.instanceId]),
      cardDb,
      [alpha, beta],
      displayDon
    );
    expect(model.selectedCount).toBe(2);
    expect(model.selectedIds).toEqual([alpha.instanceId, donA.instanceId]);
    expect(model.byId.get(donA.instanceId)?.selected).toBe(true);
    expect(model.byId.get(donB.instanceId)?.disabledReason).toBe("Selection limit reached");
    expect(model.byId.get(beta.instanceId)?.disabledReason).toBe("Selection limit reached");
    expect(model.byId.get(donRested.instanceId)?.disabledReason).toBe("Not a valid target");
    expect(model.canConfirm).toBe(true);
  });

  it("rejects a DON!! selection beyond the count and ignores DON!! for Character-only prompts", () => {
    const over = buildTargetSelectionModel(
      mixed,
      new Set([alpha.instanceId, donA.instanceId, donB.instanceId]),
      cardDb,
      [alpha, beta],
      displayDon
    );
    expect(over.canConfirm).toBe(false);

    const charactersOnly = buildTargetSelectionModel(
      prompt([alpha, beta], { countMin: 0, countMax: 2 }),
      new Set([donA.instanceId]),
      cardDb,
      [alpha, beta],
      displayDon
    );
    expect(charactersOnly.byId.has(donA.instanceId)).toBe(false);
    expect(charactersOnly.selectedIds).toEqual([]);
  });
});

describe("collectVisiblePickCards (OPT-1044)", () => {
  it("adds the viewer's hand to both fields and skips redacted cards", async () => {
    const { collectVisiblePickCards } = await import("./target-selection");
    const leader = { instanceId: "L", cardId: "OP01-001" };
    const handCard = { instanceId: "H", cardId: "OP01-016" };
    const hidden = { instanceId: "X", cardId: "hidden" };
    const me = { leader, characters: [], stage: null, hand: [handCard, hidden] };
    const opp = { leader: { instanceId: "OL", cardId: "OP01-001" }, characters: [], stage: null, hand: [{ instanceId: "OH", cardId: "hidden" }] };
    const ids = collectVisiblePickCards(me as never, opp as never).map((c) => c.instanceId);
    expect(ids).toEqual(["L", "OL", "H"]);
  });
});
