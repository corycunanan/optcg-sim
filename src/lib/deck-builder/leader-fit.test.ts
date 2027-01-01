import { describe, expect, it } from "vitest";
import {
  countUnusableCopies,
  createLeaderFit,
  getAllowedCopies,
  keepDeckRules,
} from "./leader-fit";

const card = (over: object = {}) => ({
  name: "Card",
  color: ["Red"],
  type: "Character",
  cost: 1,
  traits: [],
  ...over,
});
const noBigCards = {
  rule_modifications: [
    {
      rule_type: "DECK_RESTRICTION",
      restriction: "CANNOT_INCLUDE",
      filter: { cost_min: 5 },
    },
  ],
};

describe("createLeaderFit", () => {
  it("takes cards that share a color with the Leader", () => {
    const fits = createLeaderFit({ color: ["Red", "Blue"] });
    expect(fits(card())).toBe(true);
    expect(fits(card({ color: ["Green", "Blue"] }))).toBe(true);
    expect(fits(card({ color: ["Green"] }))).toBe(false);
  });

  it("applies the Leader's own deck rules", () => {
    const fits = createLeaderFit({ color: ["Red"], effectSchema: noBigCards });
    expect(fits(card({ cost: 4 }))).toBe(true);
    expect(fits(card({ cost: 5 }))).toBe(false);
  });
});

it("counts copies, not cards, that a Leader can't use", () => {
  expect(
    countUnusableCopies({ color: ["Red"] }, [
      { quantity: 4, card: card() },
      { quantity: 3, card: card({ color: ["Blue"] }) },
      { quantity: 2, card: card({ color: ["Green"] }) },
    ])
  ).toBe(5);
});

it("allows one copy of a restricted card and the usual limit otherwise", () => {
  expect(getAllowedCopies({ banStatus: "LEGAL" })).toBe(4);
  expect(getAllowedCopies({ banStatus: "RESTRICTED" })).toBe(1);
});

it("keeps only the deck rules of an effect schema", () => {
  expect(keepDeckRules({ ...noBigCards, effects: [{ id: "x" }] })).toEqual(
    noBigCards
  );
  expect(keepDeckRules({ effects: [{ id: "x" }] })).toBeNull();
  expect(keepDeckRules(null)).toBeNull();
});
