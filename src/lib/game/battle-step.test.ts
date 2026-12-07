import { describe, expect, it } from "vitest";
import { battleStepView, formatBattlePower, isBattleStepKind } from "./battle-step";

describe("battleStepView (Prompt Spec §7, §10)", () => {
  it("asks the defender to block, under the Battle origin", () => {
    expect(battleStepView("BLOCK_STEP", "defender")).toMatchObject({
      origin: { label: "Battle", opponent: false },
      headline: "Block with a [Blocker] Character?",
      waiting: false,
    });
  });

  it("asks the defender for Counters with the Counter Step eyebrow", () => {
    expect(battleStepView("COUNTER_STEP", "defender")).toMatchObject({
      origin: { label: "Battle · Counter Step" },
      headline: "Play Counter cards or pass",
      waiting: false,
    });
  });

  it("gives the attacker the waiting view", () => {
    expect(battleStepView("BLOCK_STEP", "attacker")).toMatchObject({
      headline: "Opponent is choosing",
      waiting: true,
      origin: { opponent: true },
    });
    expect(battleStepView("COUNTER_STEP", "attacker").headline).toBe(
      "Opponent is choosing Counters",
    );
  });

  it("recognises only the two modal battle steps", () => {
    expect(isBattleStepKind("BLOCK_STEP")).toBe(true);
    expect(isBattleStepKind("COUNTER_STEP")).toBe(true);
    expect(isBattleStepKind("DAMAGE_STEP")).toBe(false);
    expect(isBattleStepKind(null)).toBe(false);
  });

  it("formats power with thousands separators", () => {
    expect(formatBattlePower(10000)).toBe("10,000");
    expect(formatBattlePower(500)).toBe("500");
  });
});
