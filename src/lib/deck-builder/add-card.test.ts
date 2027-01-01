import { describe, expect, it } from "vitest";
import { checkCardAddition, maxCopiesInDeck, type DeckRow } from "./add-card";
import { validateDeck, type DeckCard, type DeckLeader } from "./validation";

type RuleCard = DeckCard["card"];

function card(id: string, overrides: Partial<RuleCard> = {}): RuleCard {
  return {
    id,
    name: `Card ${id}`,
    color: ["Red"],
    type: "Character",
    cost: 3,
    power: 4000,
    counter: 1000,
    attribute: [],
    effectText: "",
    triggerText: null,
    imageUrl: `https://cdn.example/${id}.png`,
    banStatus: "LEGAL",
    blockNumber: 1,
    traits: [],
    rarity: "Common",
    effectSchema: null,
    ...overrides,
  };
}

const leader = {
  ...card("L-001", { type: "Leader", name: "Luffy", cost: null }),
  life: 5,
} as DeckLeader;

const row = (target: RuleCard, quantity: number): DeckRow & DeckCard => ({
  cardId: target.id,
  quantity,
  card: target,
});

const unlimited = {
  rule_modifications: [
    { rule_type: "COPY_LIMIT_OVERRIDE", limit: "UNLIMITED" },
  ],
};

function reasonFor(rows: DeckRow[], added: RuleCard, forLeader = leader) {
  const check = checkCardAddition(forLeader, rows, added);
  return check.allowed ? null : check.reason;
}

describe("checkCardAddition", () => {
  const target = card("OP01-010");

  it("allows a card up to four copies and refuses the fifth", () => {
    expect(reasonFor([], target)).toBeNull();
    expect(reasonFor([row(target, 3)], target)).toBeNull();
    expect(reasonFor([row(target, 4)], target)).toBe("COPY_LIMIT");
  });

  it("counts alternate-art rows toward the same limit", () => {
    const alternate = card("OP01-010_p1");
    expect(reasonFor([row(target, 3), row(alternate, 1)], target)).toBe(
      "COPY_LIMIT"
    );
  });

  it("gives the most copies a deck can hold", () => {
    const alternate = card("OP01-010_p1");
    expect(maxCopiesInDeck([row(target, 3)], target)).toBe(4);
    expect(maxCopiesInDeck([row(target, 1), row(alternate, 3)], target)).toBe(
      1
    );
    expect(
      maxCopiesInDeck([], card("OP01-011", { banStatus: "RESTRICTED" }))
    ).toBe(1);
    expect(maxCopiesInDeck([], card("X", { effectSchema: unlimited }))).toBe(
      50
    );
  });

  it("lets any-number cards past four, but not past 50 cards", () => {
    const anyNumber = card("OP01-075", { effectSchema: unlimited });
    expect(reasonFor([row(anyNumber, 49)], anyNumber)).toBeNull();
    expect(reasonFor([row(anyNumber, 50)], anyNumber)).toBe("DECK_FULL");
  });

  it("refuses a card that shares no color with the Leader", () => {
    expect(reasonFor([], card("OP01-011", { color: ["Blue"] }))).toBe("COLOR");
    expect(
      reasonFor([], card("OP01-012", { color: ["Blue", "Red"] }))
    ).toBeNull();
  });

  it("refuses a card the Leader's deck rules exclude", () => {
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
    } as DeckLeader;
    expect(reasonFor([], card("OP01-013", { cost: 5 }), strict)).toBe(
      "LEADER_RESTRICTION"
    );
    expect(reasonFor([], card("OP01-014", { cost: 4 }), strict)).toBeNull();
  });

  it("refuses Leaders, banned cards, and a second restricted copy", () => {
    expect(reasonFor([], card("OP01-002", { type: "Leader" }))).toBe(
      "LEADER_CARD"
    );
    expect(reasonFor([], card("OP01-015", { banStatus: "BANNED" }))).toBe(
      "BANNED"
    );
    const restricted = card("OP01-016", { banStatus: "RESTRICTED" });
    expect(reasonFor([], restricted)).toBeNull();
    expect(reasonFor([row(restricted, 1)], restricted)).toBe("RESTRICTED");
  });

  it("refuses the second half of a banned pair, even when it's the Leader", () => {
    const second = card("EB04-058");
    expect(reasonFor([row(card("OP07-115"), 1)], second)).toBe("BANNED_PAIR");
    expect(reasonFor([], card("OP11-067"), { ...leader, id: "OP11-040" })).toBe(
      "BANNED_PAIR"
    );
  });

  it("takes banned cards and pairs when they are allowed, and nothing else", () => {
    const allowed = (rows: DeckRow[], added: RuleCard, forLeader = leader) =>
      checkCardAddition(forLeader, rows, added, { allowBanned: true });
    const banned = card("OP01-015", { banStatus: "BANNED" });
    expect(allowed([], banned)).toEqual({ allowed: true });
    expect(allowed([row(card("OP07-115"), 1)], card("EB04-058"))).toEqual({
      allowed: true,
    });
    expect(allowed([row(banned, 4)], banned)).toMatchObject({
      reason: "COPY_LIMIT",
    });
    expect(
      allowed([], card("OP01-017", { banStatus: "BANNED", color: ["Blue"] }))
    ).toMatchObject({ reason: "COLOR" });
  });

  it("takes a legal card into a deck whose Leader is banned", () => {
    expect(reasonFor([], target, { ...leader, banStatus: "BANNED" })).toBeNull();
  });

  it("still takes a legal card into a deck that breaks another rule", () => {
    const offColor = card("OP01-020", { color: ["Blue"] });
    expect(reasonFor([row(offColor, 6)], target)).toBeNull();
  });

  it("never adds a problem that the full deck check would report", () => {
    const rows = [row(target, 3), row(card("OP01-021"), 4)];
    expect(reasonFor(rows, target)).toBeNull();
    const failures = validateDeck(leader, [
      row(target, 4),
      row(card("OP01-021"), 4),
    ])
      .results.filter((result) => !result.passed)
      .map((result) => result.id);
    expect(failures).toEqual(["deck-size"]);
  });
});
