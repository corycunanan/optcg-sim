import { describe, expect, it } from "vitest";

import {
  createInitialState,
  deckBuilderReducer,
  type DeckCardEntry,
} from "../lib/deck-builder/state";

const copyLimitOverrideSchema = {
  rule_modifications: [
    { rule_type: "COPY_LIMIT_OVERRIDE", limit: "UNLIMITED" },
  ],
  effects: [],
};

function makeCard(
  id: string,
  effectSchema: unknown = null
): DeckCardEntry["card"] {
  return {
    id,
    name: id,
    color: ["Blue"],
    type: "Character",
    cost: 1,
    power: 1000,
    counter: 1000,
    life: null,
    imageUrl: "",
    banStatus: "LEGAL",
    blockNumber: 1,
    traits: [],
    attribute: [],
    effectText: "",
    triggerText: null,
    rarity: "C",
    originSet: "OP-01",
    effectSchema,
  };
}

describe("deckBuilderReducer copy limits", () => {
  it("keeps ordinary cards capped at four copies", () => {
    let state = createInitialState();
    const card = makeCard("OP01-001");

    for (let i = 0; i < 5; i++) {
      state = deckBuilderReducer(state, { type: "ADD_CARD", card });
    }

    expect(state.cards.get(card.id)?.quantity).toBe(4);
  });

  it("allows schema-driven unlimited-copy cards above four copies", () => {
    let state = createInitialState();
    const card = makeCard("OP01-075", copyLimitOverrideSchema);

    for (let i = 0; i < 8; i++) {
      state = deckBuilderReducer(state, { type: "ADD_CARD", card });
    }

    expect(state.cards.get(card.id)?.quantity).toBe(8);
  });

  it("preserves over-four quantities when importing unlimited-copy cards", () => {
    const card = makeCard("OP08-072", copyLimitOverrideSchema);
    const state = deckBuilderReducer(createInitialState(), {
      type: "REPLACE_CARDS",
      leader: null,
      cards: [
        {
          cardId: card.id,
          quantity: 12,
          selectedArtUrl: null,
          card,
        },
      ],
    });

    expect(state.cards.get(card.id)?.quantity).toBe(12);
  });
});

describe("deckBuilderReducer save revisions", () => {
  it("clears dirty state when the saved revision is still current", () => {
    let state = deckBuilderReducer(createInitialState(), {
      type: "SET_NAME",
      name: "Saved name",
    });
    state = deckBuilderReducer(state, { type: "SAVE_START" });
    state = deckBuilderReducer(state, {
      type: "SAVE_SUCCESS",
      id: "deck-1",
      savedAt: null,
    });

    expect(state.isDirty).toBe(false);
    expect(state.isSaving).toBe(false);
    expect(state.saveRevision).toBeNull();
  });

  it("keeps edits made after save started dirty when that save resolves", () => {
    let state = deckBuilderReducer(createInitialState(), {
      type: "SET_NAME",
      name: "Name sent to server",
    });
    state = deckBuilderReducer(state, { type: "SAVE_START" });
    state = deckBuilderReducer(state, {
      type: "SET_NAME",
      name: "Newer local name",
    });
    state = deckBuilderReducer(state, {
      type: "SAVE_SUCCESS",
      id: "deck-1",
      savedAt: null,
    });

    expect(state.name).toBe("Newer local name");
    expect(state.isDirty).toBe(true);
    expect(state.isSaving).toBe(false);
    expect(state.saveRevision).toBeNull();
  });
});

describe("deckBuilderReducer deck customization", () => {
  it("changes the sleeve from default to custom and back to default", () => {
    let state = createInitialState();

    state = deckBuilderReducer(state, {
      type: "SET_SLEEVE",
      sleeveUrl: "/images/card-sleeves/custom.jpg",
    });
    expect(state.sleeveUrl).toBe("/images/card-sleeves/custom.jpg");

    state = deckBuilderReducer(state, {
      type: "SET_SLEEVE",
      sleeveUrl: null,
    });
    expect(state.sleeveUrl).toBeNull();
    expect(state.isDirty).toBe(true);
    expect(state.editRevision).toBe(2);
  });

  it("changes DON art from default to custom and back to default", () => {
    let state = createInitialState();

    state = deckBuilderReducer(state, {
      type: "SET_DON_ART",
      donArtUrl: "/images/DON/custom.jpg",
    });
    expect(state.donArtUrl).toBe("/images/DON/custom.jpg");

    state = deckBuilderReducer(state, {
      type: "SET_DON_ART",
      donArtUrl: null,
    });
    expect(state.donArtUrl).toBeNull();
    expect(state.isDirty).toBe(true);
    expect(state.editRevision).toBe(2);
  });

  it("changes the DON!! back from default to custom and back to default", () => {
    let state = createInitialState();
    expect(state.donBackUrl).toBeNull();

    state = deckBuilderReducer(state, {
      type: "SET_DON_BACK",
      donBackUrl: "/images/card-sleeves/Nami.jpg",
    });
    expect(state.donBackUrl).toBe("/images/card-sleeves/Nami.jpg");

    state = deckBuilderReducer(state, {
      type: "SET_DON_BACK",
      donBackUrl: null,
    });
    expect(state.donBackUrl).toBeNull();
    expect(state.isDirty).toBe(true);
    expect(state.editRevision).toBe(2);
  });

  it("restores a snapshot saved before DON!! backs existed", () => {
    const legacy: Partial<ReturnType<typeof createInitialState>> =
      createInitialState();
    delete legacy.donBackUrl;
    const state = deckBuilderReducer(createInitialState(), {
      type: "RESTORE_SNAPSHOT",
      state: legacy as ReturnType<typeof createInitialState>,
    });
    expect(state.donBackUrl).toBeNull();
  });
});

describe("deckBuilderReducer Leader and import", () => {
  const leader = (id: string, color: string) => ({
    ...makeCard(id),
    type: "Leader",
    color: [color],
  });
  const row = (id: string, color: string, quantity: number): DeckCardEntry => ({
    cardId: id,
    quantity,
    selectedArtUrl: null,
    card: { ...makeCard(id), color: [color] },
  });
  const deck = () => ({
    ...createInitialState(),
    leader: leader("L-BLUE", "Blue"),
    leaderArtUrl: "blue-alt.png",
    testOrder: { life: ["B"], hand: [] },
    sleeveUrl: "sleeve.png",
    cards: new Map([
      ["B", row("B", "Blue", 4)],
      ["R", row("R", "Red", 2)],
    ]),
  });

  it("PICK_LEADER takes out the cards the new Leader can't use", () => {
    const next = deckBuilderReducer(deck(), {
      type: "PICK_LEADER",
      leader: leader("L-RED", "Red"),
      artUrl: "red-alt.png",
    });
    expect([...next.cards.keys()]).toEqual(["R"]);
    expect(next).toMatchObject({
      leaderArtUrl: "red-alt.png",
      testOrder: null,
      sleeveUrl: "sleeve.png",
      isDirty: true,
    });
  });

  it("picking the same Leader only changes its art", () => {
    const before = deck();
    const same = { type: "PICK_LEADER", leader: before.leader! } as const;
    expect(
      deckBuilderReducer(before, { ...same, artUrl: before.leaderArtUrl })
    ).toBe(before);
    const next = deckBuilderReducer(before, { ...same, artUrl: null });
    expect(next).toMatchObject({ leaderArtUrl: null, isDirty: true });
    expect(next.cards).toBe(before.cards);
    expect(next.testOrder).toBe(before.testOrder);
  });

  it("REPLACE_CARDS replaces, merges, limits and filters the list", () => {
    const next = deckBuilderReducer(deck(), {
      type: "REPLACE_CARDS",
      leader: null,
      cards: [row("N", "Blue", 3), row("N", "Blue", 3), row("R", "Red", 1)],
    });
    expect([...next.cards.values()].map((e) => [e.cardId, e.quantity])).toEqual(
      [["N", 4]]
    );
    expect(next).toMatchObject({
      leaderArtUrl: "blue-alt.png",
      sleeveUrl: "sleeve.png",
      testOrder: null,
    });
  });

  it("REPLACE_CARDS stops a restricted card at one copy", () => {
    const entry = row("N", "Blue", 4);
    const next = deckBuilderReducer(deck(), {
      type: "REPLACE_CARDS",
      leader: null,
      cards: [{ ...entry, card: { ...entry.card, banStatus: "RESTRICTED" } }],
    });
    expect(next.cards.get("N")?.quantity).toBe(1);
  });

  it("REPLACE_CARDS keeps every card while there is no Leader", () => {
    const next = deckBuilderReducer(createInitialState(), {
      type: "REPLACE_CARDS",
      leader: null,
      cards: [row("N", "Blue", 3), row("R", "Red", 1)],
    });
    expect(next.cards.size).toBe(2);
  });

  it("ADD_CARD uses the picked art only for a card new to the deck", () => {
    const card = makeCard("NEW");
    const once = deckBuilderReducer(createInitialState(), {
      type: "ADD_CARD",
      card,
      artUrl: "one.png",
    });
    const twice = deckBuilderReducer(once, {
      type: "ADD_CARD",
      card,
      artUrl: "two.png",
    });
    expect(twice.cards.get("NEW")).toMatchObject({
      quantity: 2,
      selectedArtUrl: "one.png",
    });
  });
});
