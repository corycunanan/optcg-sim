import { describe, expect, it } from "vitest";
import {
  breaksBanList,
  deckProblemText,
  describeDeckProblems,
} from "./deck-problems";
import { validateDeck, type DeckCard, type DeckLeader } from "./validation";

const leader = {
  id: "OP01-001",
  name: "Roronoa Zoro",
  color: ["Red"],
  type: "Leader",
  life: 5,
  power: 5000,
  imageUrl: "",
  traits: [],
  effectText: "",
} satisfies DeckLeader;

function row(
  cardId: string,
  quantity: number,
  overrides: Partial<DeckCard["card"]> = {}
): DeckCard {
  return {
    cardId,
    quantity,
    card: {
      id: cardId,
      name: `Card ${cardId}`,
      color: ["Red"],
      type: "Character",
      cost: 1,
      power: 1000,
      counter: 1000,
      imageUrl: "",
      banStatus: "LEGAL",
      blockNumber: 1,
      traits: [],
      rarity: "Common",
      ...overrides,
    },
  };
}

/** 48 legal cards, so a test adds its own problem on top. */
const filler = Array.from({ length: 12 }, (_, i) => row(`ST01-0${i + 10}`, 4));

function problems(cards: DeckCard[], forLeader: DeckLeader | null = leader) {
  return describeDeckProblems(validateDeck(forLeader, cards), {
    leader: forLeader,
    cards,
  });
}

const texts = (...args: Parameters<typeof problems>) =>
  problems(...args).map(deckProblemText);

describe("describeDeckProblems", () => {
  it("is empty only for a legal deck", () => {
    expect(texts([...filler, row("OP01-016", 2)])).toEqual([]);
  });

  it("asks for a Leader first, then for the missing cards", () => {
    expect(texts([], null)).toEqual(["Pick a Leader.", "Add 50 more cards."]);
  });

  it.each([
    [1, "Add 1 more card."],
    [3, "Remove 1 card."],
    [4, "Remove 2 cards."],
  ])("words the deck size with %i extra cards", (quantity, text) => {
    expect(texts([...filler, row("OP01-016", quantity)])).toEqual([text]);
  });

  it("reports a 50-card deck with too many copies, counting alternate arts once", () => {
    const cards = [
      ...filler.slice(0, 11),
      row("OP01-016", 4, { name: "Nami" }),
      row("OP01-016_p1", 2, { name: "Nami" }),
    ];
    expect(texts(cards)).toEqual(["Too many copies (limit 4): Nami (6)."]);
    expect(problems(cards)[0].parts).toContainEqual({
      text: "Nami",
      cardId: "OP01-016",
    });
  });

  it("names off-color, banned, restricted and Leader cards", () => {
    expect(
      texts([
        ...filler,
        row("OP01-016", 2, {
          name: "Nami",
          color: ["Blue"],
          banStatus: "RESTRICTED",
        }),
        row("OP01-017", 1, { name: "Usopp", banStatus: "BANNED" }),
        row("OP01-002", 1, { name: "Law", type: "Leader" }),
      ])
    ).toEqual([
      "Remove 2 cards.",
      "Doesn't match your Leader's color: Nami.",
      "Banned: Usopp.",
      "Restricted to 1 copy: Nami (2).",
      "Leaders can't be in the main deck: Law.",
    ]);
  });

  it("names the Leader whose own rules a card breaks", () => {
    const strict = {
      ...leader,
      effectSchema: {
        rule_modifications: [
          {
            rule_type: "DECK_RESTRICTION",
            restriction: "CANNOT_INCLUDE",
            filter: { cost_min: 5 },
          },
        ],
      },
    };
    expect(
      texts([...filler, row("OP01-016", 2, { name: "Nami", cost: 5 })], strict)
    ).toEqual(["Roronoa Zoro can't use: Nami."]);
  });

  it("names both halves of a banned pair, the Leader included", () => {
    const paired = { ...leader, id: "OP11-040", name: "Luffy" };
    expect(
      texts([...filler, row("OP11-067", 2, { name: "Katakuri" })], paired)
    ).toEqual(["Can't be in the same deck: Luffy and Katakuri."]);
  });

  it("names a banned Leader", () => {
    const found = problems([...filler, row("OP01-030", 2)], {
      ...leader,
      banStatus: "BANNED",
    });
    expect(found.map(deckProblemText)).toEqual(["Banned: Roronoa Zoro."]);
    expect(breaksBanList(found)).toBe(true);
    expect(breaksBanList(problems([]))).toBe(false);
  });

  it("stops at five names", () => {
    const blue = Array.from({ length: 8 }, (_, i) =>
      row(`OP02-01${i}`, 1, { name: `Blue ${i}`, color: ["Blue"] })
    );
    expect(texts([...filler, ...blue])).toContain(
      "Doesn't match your Leader's color: Blue 0, Blue 1, Blue 2, Blue 3, Blue 4 and 3 more."
    );
  });

  it("tells apart different cards that share a name", () => {
    const blue = { name: "Nami", color: ["Blue"] };
    expect(
      texts([...filler, row("OP01-016", 1, blue), row("OP08-106", 1, blue)])
    ).toEqual([
      "Doesn't match your Leader's color: Nami OP01-016, Nami OP08-106.",
    ]);
  });
});
