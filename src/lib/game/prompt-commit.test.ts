import type { PromptOptions } from "@shared/game-types";
import { describe, expect, it } from "vitest";
import {
  commitModeFor,
  enterConfirms,
  isPromptAnsweredByDrag,
  PICK_TARGET,
  promptButtonId,
  promptButtons,
  stagesSelection,
  type PromptInteraction,
} from "./prompt-commit";

describe("commit rule (Prompt Spec §3), row by row", () => {
  const table: Array<
    [string, PromptInteraction, "click" | "confirm" | "drop"]
  > = [
    ["Card pick (targets, costs, hidden-zone picks)", "card-pick", "confirm"],
    ["DON!! picks of every kind", "don-pick", "confirm"],
    ["Choose a cost to pay", "choose-cost", "confirm"],
    [
      "Activate an effect? where the effect has a cost",
      "activate-with-cost",
      "confirm",
    ],
    [
      "Activate an effect? where the effect has no cost",
      "activate-no-cost",
      "click",
    ],
    ["Choose one between effects", "choose-effect", "click"],
    ["Top or Bottom, Active or Rested", "binary-choice", "click"],
    ["Number buttons", "number-choice", "click"],
    ["Life Trigger: Activate or Add to hand", "life-trigger", "click"],
    ["Counter card dragged to a target", "counter-drag", "drop"],
    ["A single DON!! dragged to a target", "don-drag", "drop"],
    ["Counter card by click path", "counter-click", "confirm"],
  ];

  it.each(table)("%s commits on %s", (_row, interaction, mode) => {
    expect(commitModeFor(interaction)).toBe(mode);
  });

  it("gives Reset to exactly the interactions that stage a selection", () => {
    for (const [, interaction, mode] of table) {
      expect(stagesSelection(interaction)).toBe(mode === "confirm");
    }
  });
});

describe("promptButtons (Prompt Spec §4)", () => {
  const words = (spec: Parameters<typeof promptButtons>[0]) =>
    promptButtons(spec).map((button) => button.word);

  it("shows Confirm only on a mandatory exact-count pick", () => {
    expect(
      words({
        kind: "pick",
        countMin: 2,
        countMax: 2,
        selectedCount: 0,
        selectionLegal: false,
      })
    ).toEqual(["Confirm"]);
  });

  it("shows Skip beside Confirm on every up-to-N pick", () => {
    expect(
      words({
        kind: "pick",
        countMin: 0,
        countMax: 2,
        selectedCount: 0,
        selectionLegal: true,
      })
    ).toEqual(["Skip", "Confirm"]);
  });

  it("shows Skip on an optional cost pick", () => {
    expect(
      words({
        kind: "pick",
        countMin: 1,
        countMax: 1,
        selectedCount: 0,
        selectionLegal: false,
        optional: true,
      })
    ).toEqual(["Skip", "Confirm"]);
  });

  it("puts Back to the left on a later step", () => {
    expect(
      words({
        kind: "pick",
        countMin: 1,
        countMax: 1,
        selectedCount: 1,
        selectionLegal: true,
        canGoBack: true,
      })
    ).toEqual(["Back", "Confirm"]);
  });

  it("keeps Confirm disabled until the selection is legal and holds a card", () => {
    const confirm = (selectedCount: number, selectionLegal: boolean) =>
      promptButtons({
        kind: "pick",
        countMin: 0,
        countMax: 2,
        selectedCount,
        selectionLegal,
      }).find((button) => button.word === "Confirm")!;
    expect(confirm(0, true).disabled).toBe(true);
    expect(confirm(1, false).disabled).toBe(true);
    expect(confirm(1, true).disabled).toBe(false);
  });

  it("uses Activate and Skip for an optional effect, Activate and Add to hand for a Trigger, Confirm and Pass in battle", () => {
    expect(words({ kind: "optional-effect" })).toEqual(["Skip", "Activate"]);
    expect(words({ kind: "life-trigger" })).toEqual([
      "Add to hand",
      "Activate",
    ]);
    expect(words({ kind: "battle-step", selectionLegal: false })).toEqual([
      "Pass",
      "Confirm",
    ]);
  });

  it("never uses Cancel, and the primary is always rightmost", () => {
    const specs: Array<Parameters<typeof promptButtons>[0]> = [
      {
        kind: "pick",
        countMin: 1,
        countMax: 1,
        selectedCount: 1,
        selectionLegal: true,
      },
      {
        kind: "pick",
        countMin: 0,
        countMax: 3,
        selectedCount: 1,
        selectionLegal: true,
        canGoBack: true,
      },
      { kind: "optional-effect" },
      { kind: "life-trigger" },
      { kind: "battle-step", selectionLegal: true },
    ];
    for (const spec of specs) {
      const buttons = promptButtons(spec);
      expect(buttons.map((b) => b.word)).not.toContain("Cancel");
      expect(buttons.at(-1)!.primary).toBe(true);
      expect(buttons.filter((b) => b.primary)).toHaveLength(1);
    }
  });

  it("derives stable ids", () => {
    expect(promptButtonId("Add to hand")).toBe("add-to-hand");
    expect(promptButtonId("Confirm")).toBe("confirm");
  });
});

describe("enterConfirms", () => {
  const confirmButtons = (disabled: boolean) =>
    promptButtons({
      kind: "pick",
      countMin: 1,
      countMax: 1,
      selectedCount: disabled ? 0 : 1,
      selectionLegal: !disabled,
    });
  const key = (overrides: Partial<KeyboardEvent> & { target?: unknown } = {}) =>
    ({
      key: "Enter",
      repeat: false,
      isComposing: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      target: { closest: () => null },
      ...overrides,
    }) as unknown as KeyboardEvent;

  it("commits only while Confirm is enabled", () => {
    expect(enterConfirms(key(), confirmButtons(false))).toBe(true);
    expect(enterConfirms(key(), confirmButtons(true))).toBe(false);
    expect(
      enterConfirms(key(), promptButtons({ kind: "optional-effect" }))
    ).toBe(false);
  });

  it("ignores other keys, repeats and modifiers", () => {
    expect(enterConfirms(key({ key: "a" }), confirmButtons(false))).toBe(false);
    expect(enterConfirms(key({ repeat: true }), confirmButtons(false))).toBe(
      false
    );
    expect(enterConfirms(key({ shiftKey: true }), confirmButtons(false))).toBe(
      false
    );
  });

  it("leaves Enter to inputs and focused buttons", () => {
    const inInput = key({
      target: {
        closest: () => ({ matches: () => false }),
      } as unknown as EventTarget,
    });
    expect(enterConfirms(inInput, confirmButtons(false))).toBe(false);
  });

  it("confirms from a focused pick target while Confirm is enabled (OPT-1111)", () => {
    const onPickCard = key({
      target: {
        closest: () => ({ matches: (selector: string) => selector === PICK_TARGET }),
      } as unknown as EventTarget,
    });
    expect(enterConfirms(onPickCard, confirmButtons(false))).toBe(true);
    expect(enterConfirms(onPickCard, confirmButtons(true))).toBe(false);
  });
});

describe("isPromptAnsweredByDrag (OPT-1112)", () => {
  it("keeps the drag layer on only for prompts answered by a drag", () => {
    expect(
      isPromptAnsweredByDrag({ promptType: "REDISTRIBUTE_DON" } as PromptOptions)
    ).toBe(true);
    expect(
      isPromptAnsweredByDrag({ promptType: "OPTIONAL_EFFECT" } as PromptOptions)
    ).toBe(false);
    expect(isPromptAnsweredByDrag(null)).toBe(false);
  });
});
