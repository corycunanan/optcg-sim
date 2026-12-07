import { describe, expect, it } from "vitest";
import {
  choiceBullets,
  choiceOptions,
  UNAVAILABLE_REASON,
} from "./choice-options";

const TEXT =
  "[On Play] Choose one:\n• Rest up to 1 of your opponent's Characters with a cost of 4 or less.\n• Draw 1 card.\n• Trash 2 cards from your hand: K.O. up to 1 of your opponent's Characters.";

describe("choiceBullets", () => {
  it("reads every bullet in printed order", () => {
    expect(choiceBullets(TEXT)).toEqual([
      "Rest up to 1 of your opponent's Characters with a cost of 4 or less.",
      "Draw 1 card.",
      "Trash 2 cards from your hand: K.O. up to 1 of your opponent's Characters.",
    ]);
  });

  it("ends the last bullet at its line and ignores text without bullets", () => {
    expect(choiceBullets("Choose one: • A. • B.\nThen, draw 1 card.")).toEqual([
      "A.",
      "B.",
    ]);
    expect(choiceBullets("Choose a cost to pay")).toEqual([]);
  });
});

describe("choiceOptions", () => {
  it("puts an option the worker left out back in its place, dimmed", () => {
    const options = choiceOptions(
      {
        effectDescription: TEXT,
        choices: [
          { id: "0", label: "Rest a Character" },
          { id: "1", label: "Draw 1 card" },
        ],
      },
      "choose-effect"
    );
    expect(options.map((option) => option.id)).toEqual(["0", "1", null]);
    expect(options.map((option) => option.emblem)).toEqual(["1", "2", "3"]);
    expect(options[0]).toMatchObject({
      title: "Rest a Character",
      text: "Rest up to 1 of your opponent's Characters with a cost of 4 or less.",
      disabled: false,
    });
    // Title and text say the same thing: the text is dropped.
    expect(options[1].text).toBeUndefined();
    expect(options[2]).toMatchObject({
      title: "Trash 2 cards from your hand",
      disabled: true,
      reason: UNAVAILABLE_REASON,
    });
  });

  it("uses the labels alone when the text has no bullets", () => {
    const options = choiceOptions(
      {
        effectDescription: "Choose a cost to pay",
        choices: [
          { id: "0", label: "Trash 1 card from your hand" },
          { id: "2", label: "Rest this Leader", disabled: true },
        ],
      },
      "choose-cost"
    );
    expect(options).toEqual([
      {
        id: "0",
        emblem: "1",
        title: "Trash 1 card from your hand",
        text: undefined,
        disabled: false,
        reason: undefined,
      },
      {
        id: "2",
        emblem: "2",
        title: "Rest this Leader",
        text: undefined,
        disabled: true,
        reason: UNAVAILABLE_REASON,
      },
    ]);
  });
});
