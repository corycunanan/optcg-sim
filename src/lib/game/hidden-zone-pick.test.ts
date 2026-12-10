import { describe, expect, it } from "vitest";
import type {
  ArrangeTopCardsPrompt,
  CardInstance,
  SelectTargetPrompt,
} from "@shared/game-types";
import {
  arrangeDestinations,
  classifyHiddenZonePick,
  gridTypeChips,
  gridZoneTabLabel,
  gridZoneTitle,
  isSameNameReason,
  hiddenPickCanSkip,
  hiddenPickHelperLine,
  matchPickLook,
  moveInOrder,
  pickableFirst,
  sortGridCards,
  togglePick,
} from "./hidden-zone-pick";

function card(
  instanceId: string,
  zone: CardInstance["zone"],
  owner: 0 | 1 = 0
): CardInstance {
  return {
    instanceId,
    cardId: "OP01-010",
    zone,
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: owner,
    owner,
  };
}

function select(
  cards: CardInstance[],
  extra: Partial<SelectTargetPrompt> = {}
): SelectTargetPrompt {
  return {
    promptType: "SELECT_TARGET",
    cards,
    validTargets: cards.map((c) => c.instanceId),
    effectDescription: "",
    countMin: 0,
    countMax: 1,
    ctaLabel: "Confirm",
    ...extra,
  };
}

describe("two-zone helper line (Prompt Spec §6.3)", () => {
  it("names the visible zone first", () => {
    expect(
      hiddenPickHelperLine({ zones: ["trash"], placeZones: ["hand"], countMin: 1, countMax: 1 })
    ).toBe("Select 1 from your hand or trash");
  });

  it("names two hidden zones", () => {
    expect(
      hiddenPickHelperLine({ zones: ["deck", "trash"], countMin: 0, countMax: 5 })
    ).toBe("Select up to 5 from your deck or trash");
  });

  it("labels a zone tab", () => {
    expect(gridZoneTabLabel("deck")).toBe("Deck");
    expect(gridZoneTabLabel("trash")).toBe("Trash");
  });

  it("recognises a unique-name clash", () => {
    expect(isSameNameReason('Already selected a card named "Koala"')).toBe(true);
    expect(isSameNameReason("Not a valid target")).toBe(false);
  });
});

describe("classifyHiddenZonePick (Prompt Spec §6.2)", () => {
  it("routes a trash pick of up to 7 cards to the fan", () => {
    const cards = Array.from({ length: 7 }, (_, i) => card(`t${i}`, "TRASH"));
    const pick = classifyHiddenZonePick(select(cards), new Set());
    expect(pick).toMatchObject({ kind: "select", layout: "fan", zones: ["trash"], blind: false });
  });

  it("routes more than 7 cards to the grid", () => {
    const cards = Array.from({ length: 8 }, (_, i) => card(`t${i}`, "TRASH"));
    expect(classifyHiddenZonePick(select(cards), new Set())?.layout).toBe("grid");
  });

  it("leaves on-board and hand picks to the board", () => {
    const cards = [card("c1", "CHARACTER"), card("h1", "HAND")];
    expect(
      classifyHiddenZonePick(select(cards), new Set(["c1", "h1"]))
    ).toBeNull();
  });

  it("splits a hand-or-trash pool: trash in the fan, hand in place (§6.3)", () => {
    const cards = [card("h1", "HAND"), card("t1", "TRASH"), card("t2", "TRASH")];
    const pick = classifyHiddenZonePick(select(cards), new Set(["h1"]));
    expect(pick).toMatchObject({ layout: "fan", zones: ["trash"], placeZones: ["hand"] });
    expect(pick?.cards.map((c) => c.instanceId)).toEqual(["t1", "t2"]);
    expect([...(pick?.placeIds ?? [])]).toEqual(["h1"]);
  });

  it("opens two hidden zones in the grid, whatever the count", () => {
    const cards = [card("d1", "DECK"), card("t1", "TRASH")];
    const pick = classifyHiddenZonePick(select(cards), new Set());
    expect(pick).toMatchObject({ layout: "grid", zones: ["deck", "trash"], placeZones: [] });
  });

  it("leaves a pool whose cards all sit in place to the on-board pick", () => {
    const cards = [card("h1", "HAND"), card("c1", "CHARACTER")];
    expect(classifyHiddenZonePick(select(cards), new Set(["h1", "c1"]))).toBeNull();
  });

  it("leaves a card the board cannot show to the dialog", () => {
    const cards = [card("h1", "HAND", 1), card("t1", "TRASH")];
    expect(classifyHiddenZonePick(select(cards), new Set())).toBeNull();
  });

  it("leaves an arrange prompt of Life cards to its own route", () => {
    const prompt: ArrangeTopCardsPrompt = {
      promptType: "ARRANGE_TOP_CARDS",
      cards: [card("l1", "LIFE"), card("l2", "LIFE")],
      effectDescription: "",
      canSendToBottom: false,
    };
    expect(classifyHiddenZonePick(prompt, new Set())).toBeNull();
  });

  it("treats a blind hand pick as the opponent's hand, always in the fan", () => {
    const cards = Array.from({ length: 9 }, (_, i) => card(`b${i}`, "HAND", 1));
    const pick = classifyHiddenZonePick(
      select(cards, { blindSelection: true, countMin: 1 }),
      new Set()
    );
    expect(pick).toMatchObject({ zones: ["opponent-hand"], layout: "fan", blind: true });
  });

  it("routes an arrange prompt to the deck", () => {
    const prompt: ArrangeTopCardsPrompt = {
      promptType: "ARRANGE_TOP_CARDS",
      cards: [card("d1", "DECK"), card("d2", "DECK")],
      effectDescription: "",
      canSendToBottom: true,
    };
    expect(classifyHiddenZonePick(prompt, new Set())).toMatchObject({
      kind: "arrange",
      zones: ["deck"],
      layout: "fan",
    });
  });
});

describe("hiddenPickHelperLine (Prompt Spec §5)", () => {
  it("names the top N of the deck for a look", () => {
    expect(
      hiddenPickHelperLine({ zones: ["deck"], countMin: 0, countMax: 1, lookCount: 5 })
    ).toBe("Select up to 1 from the top 5 of your deck");
  });

  it("names the trash, the opponent's trash and the opponent's hand", () => {
    expect(hiddenPickHelperLine({ zones: ["trash"], countMin: 1, countMax: 1 })).toBe(
      "Select 1 from your trash"
    );
    expect(
      hiddenPickHelperLine({ zones: ["trash"], countMin: 0, countMax: 2, owner: "opponent" })
    ).toBe("Select up to 2 from your opponent's trash");
    expect(
      hiddenPickHelperLine({ zones: ["opponent-hand"], countMin: 2, countMax: 2 })
    ).toBe("Select 2 from your opponent's hand");
  });
});

describe("Skip on a hidden-zone pick (rules 8-4-4-1, 8-4-4-2)", () => {
  it("shows Skip on an up to N pick only", () => {
    expect(hiddenPickCanSkip({ countMin: 0 })).toBe(true);
    expect(hiddenPickCanSkip({ countMin: 2, blindSelection: true })).toBe(false);
  });
});

describe("togglePick", () => {
  it("drops the earliest pick past the limit", () => {
    expect(togglePick(["a"], "b", 1)).toEqual(["b"]);
    expect(togglePick(["a", "b"], "c", 2)).toEqual(["b", "c"]);
  });

  it("unpicks a picked card", () => {
    expect(togglePick(["a", "b"], "a", 2)).toEqual(["b"]);
  });
});

describe("moveInOrder", () => {
  it("moves a card and clamps the place", () => {
    expect(moveInOrder(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(moveInOrder(["a", "b", "c"], "a", 9)).toEqual(["b", "c", "a"]);
  });
});

describe("arrangeDestinations", () => {
  it("offers Top and Bottom only for TOP_OR_BOTTOM", () => {
    expect(arrangeDestinations({ restDestination: "TOP_OR_BOTTOM", canSendToBottom: true })).toEqual([
      "top",
      "bottom",
    ]);
    expect(arrangeDestinations({ canSendToBottom: true })).toEqual(["bottom"]);
    expect(arrangeDestinations({ canSendToBottom: false })).toEqual(["top"]);
  });
});

describe("matchPickLook", () => {
  it("finds the look holding every card and maps each card to its slot", () => {
    const looks = [
      { id: "old", instanceIds: ["x", "y"] },
      { id: "new", instanceIds: ["a", "b", "c"] },
    ];
    const match = matchPickLook(looks, [{ instanceId: "c" }, { instanceId: "a" }]);
    expect(match?.look.id).toBe("new");
    expect([...match!.slotOf]).toEqual([
      ["c", 2],
      ["a", 0],
    ]);
  });

  it("finds nothing when a card is not in any look", () => {
    expect(matchPickLook([{ id: "l", instanceIds: ["a"] }], [{ instanceId: "z" }])).toBeNull();
  });
});

describe("grid (OPT-1097)", () => {
  const facts: Record<string, { type: string; cost: number; name: string }> = {
    E1: { type: "Event", cost: 1, name: "Gum-Gum" },
    C5: { type: "Character", cost: 5, name: "Zeff" },
    C2: { type: "Character", cost: 2, name: "Koby" },
    S1: { type: "Stage", cost: 1, name: "Sunny" },
  };
  const cards = ["S1", "C5", "E1", "C2"].map((cardId, i) => ({ instanceId: `i${i}`, cardId }));

  it("sorts a deck by type, then cost, never in deck order", () => {
    expect(sortGridCards(cards, "deck", (id) => facts[id]).map((c) => c.cardId)).toEqual([
      "C2",
      "C5",
      "E1",
      "S1",
    ]);
  });

  it("keeps a trash newest first, as given", () => {
    expect(sortGridCards(cards, "trash", (id) => facts[id]).map((c) => c.cardId)).toEqual([
      "S1",
      "C5",
      "E1",
      "C2",
    ]);
  });

  it("builds type chips with counts", () => {
    expect(gridTypeChips(["Character", "Event", "Character", undefined])).toEqual([
      { type: null, label: "All", count: 4 },
      { type: "Character", label: "Character", count: 2 },
      { type: "Event", label: "Event", count: 1 },
    ]);
  });

  it("titles the grid by zone and owner", () => {
    expect(gridZoneTitle("trash", "self")).toBe("Your trash");
    expect(gridZoneTitle("trash", "opponent")).toBe("Your opponent's trash");
  });
});

describe("pickableFirst", () => {
  it("moves dimmed cards to the bottom and keeps each group's order", () => {
    const cards = ["a", "B", "c", "D", "e"];
    expect(pickableFirst(cards, (id) => id === id.toUpperCase())).toEqual([
      "a",
      "c",
      "e",
      "B",
      "D",
    ]);
  });
});
