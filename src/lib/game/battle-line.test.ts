import { describe, expect, it } from "vitest";
import type { BattlePreview, CardDb } from "@shared/game-types";
import {
  battleLineModel,
  boardPowerTag,
  counterDragTag,
  markedPower,
  outcomeBadge,
  plainBattleLine,
  powerChangeRow,
  powerChangeTotal,
  spokenPower,
} from "./battle-line";

const cardDb = {
  "OP01-001": { name: "Zoro" },
  "OP01-025": { name: "Nami" },
} as unknown as CardDb;

function preview(overrides: Partial<BattlePreview> = {}): BattlePreview {
  return {
    battleId: "b1",
    step: "COUNTER_STEP",
    attacker: {
      instanceId: "atk",
      cardId: "OP01-001",
      controller: 0,
      basePower: 5000,
      power: 7000,
      powerChanges: [
        { sourceCardId: null, kind: "DON", amount: 2000 },
      ],
      powerChangeTotal: 2000,
    },
    target: {
      instanceId: "tgt",
      cardId: "OP01-025",
      controller: 1,
      basePower: 5000,
      power: 5000,
      powerChanges: [],
      powerChangeTotal: 0,
    },
    outcome: { kind: "KO", koInstanceId: "tgt" },
    ...overrides,
  };
}

describe("markedPower (§5 Power)", () => {
  it("shows only the new value, with ▲ or ▼ and thousands separators", () => {
    expect(markedPower(5000, 10000)).toBe("▲ 10,000");
    expect(markedPower(5000, 3000)).toBe("▼ 3,000");
    expect(markedPower(5000, 5000)).toBe("5,000");
  });

  it("speaks the direction, not the arrow", () => {
    expect(spokenPower(5000, 7000)).toBe("7,000 power, raised");
    expect(spokenPower(5000, 4000)).toBe("4,000 power, lowered");
    expect(spokenPower(5000, 5000)).toBe("5,000 power");
  });
});

describe("power modifiers tooltip rows (§7.4)", () => {
  it("lists each change by source card ID, then the total", () => {
    expect(
      powerChangeRow({ sourceCardId: "OP01-006", kind: "COUNTER", amount: 2000 }),
    ).toEqual({ source: "OP01-006", value: "+2,000" });
    expect(
      powerChangeRow({ sourceCardId: "OP02-010", kind: "EFFECT", amount: -1000 }),
    ).toEqual({ source: "OP02-010", value: "-1,000" });
    expect(powerChangeRow({ sourceCardId: null, kind: "DON", amount: 1000 })).toEqual({
      source: "DON!!",
      value: "+1,000",
    });
    expect(
      powerChangeRow({ sourceCardId: "OP03-001", kind: "EFFECT", amount: 0, sets: true }),
    ).toEqual({ source: "OP03-001", value: "becomes 0" });
    // OPT-1117: an effect whose source the viewer cannot see arrives unnamed.
    expect(powerChangeRow({ sourceCardId: null, kind: "EFFECT", amount: 1000 })).toEqual({
      source: "Effect",
      value: "+1,000",
    });
    expect(powerChangeTotal(3000)).toBe("Total: +3,000");
    expect(powerChangeTotal(-2000)).toBe("Total: -2,000");
  });
});

describe("outcomeBadge (§7.4)", () => {
  it("words each engine outcome for the defender", () => {
    expect(outcomeBadge({ kind: "TAKE_DAMAGE", damage: 1 }, "Nami").text).toBe(
      "You take 1 damage",
    );
    expect(outcomeBadge({ kind: "TAKE_DAMAGE", damage: 2 }, "Nami").text).toBe(
      "You take 2 damage",
    );
    expect(outcomeBadge({ kind: "LOSE_GAME" }, "Nami").text).toBe("You lose the game");
    expect(outcomeBadge({ kind: "KO", koInstanceId: "tgt" }, "Nami").text).toBe(
      "Nami is K.O.'d",
    );
    expect(outcomeBadge({ kind: "NO_DAMAGE" }, "Nami")).toEqual({
      text: "No damage",
      tone: "safe",
    });
    expect(
      outcomeBadge({ kind: "PREVENTED", preventedBy: "PROHIBITION" }, "Nami").text,
    ).toBe("No damage");
  });
});

describe("battleLineModel", () => {
  it("names both fighters and gives the defender the badge", () => {
    const model = battleLineModel(preview(), 1, cardDb);
    expect(model.attacker).toMatchObject({ name: "Zoro", power: 7000, total: "Total: +2,000" });
    expect(model.target).toMatchObject({ name: "Nami", power: 5000, changes: [] });
    expect(model.outcome?.text).toBe("Nami is K.O.'d");
  });

  it("shows no badge to the attacker or a spectator", () => {
    expect(battleLineModel(preview(), 0, cardDb).outcome).toBeNull();
    expect(battleLineModel(preview(), null, cardDb).outcome).toBeNull();
    // The attacker's snapshot carries no outcome at all (OPT-1117).
    expect(battleLineModel(preview({ outcome: undefined }), 0, cardDb).outcome).toBeNull();
  });
});

describe("counterDragTag (§7.3)", () => {
  it("is the power the target would have, from the worker's option", () => {
    const withOptions = preview({
      counterOptions: [
        {
          instanceId: "h1",
          cardId: "OP01-025",
          counterPower: 2000,
          targetPowerAfter: 7000,
          playable: true,
        },
      ],
    });
    expect(counterDragTag(withOptions, "h1")).toBe("▲ 7,000");
    expect(counterDragTag(withOptions, "other")).toBeNull();
    expect(counterDragTag(null, "h1")).toBeNull();
  });

  it("shows no tag for a Counter the worker marks unplayable", () => {
    const unplayable = preview({
      counterOptions: [
        {
          instanceId: "h1",
          cardId: "OP01-025",
          counterPower: 2000,
          targetPowerAfter: 7000,
          playable: false,
        },
      ],
    });
    expect(counterDragTag(unplayable, "h1")).toBeNull();
  });
});

describe("plainBattleLine (no worker preview)", () => {
  it("leaves the modifiers unknown and gives no badge", () => {
    const line = plainBattleLine(
      { name: "Zoro", power: 7000 },
      { name: "Nami", power: 5000 },
    );
    expect(line.attacker.changes).toBeNull();
    expect(line.attacker.total).toBeNull();
    expect(line.target.changes).toBeNull();
    expect(line.outcome).toBeNull();
  });
});

describe("boardPowerTag (OPT-1120)", () => {
  it("marks raised and lowered power with the spoken form", () => {
    expect(boardPowerTag({ basePower: 5000, effectivePower: 6000 })).toEqual({
      mark: "up",
      text: "▲ 6,000",
      spoken: "6,000 power, raised",
    });
    expect(boardPowerTag({ basePower: 5000, effectivePower: 3000 })).toEqual({
      mark: "down",
      text: "▼ 3,000",
      spoken: "3,000 power, lowered",
    });
  });

  it("shows nothing for unchanged power or missing worker fields", () => {
    expect(boardPowerTag({ basePower: 5000, effectivePower: 5000 })).toBeNull();
    expect(boardPowerTag({ effectivePower: 5000 })).toBeNull();
    expect(boardPowerTag({})).toBeNull();
  });
});
