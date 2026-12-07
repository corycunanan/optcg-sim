import { describe, expect, it } from "vitest";
import type { PlayerChoicePrompt } from "@shared/game-types";
import {
  buttonChoiceCopy,
  choiceValue,
  classifyPlayerChoice,
} from "./player-choice";

const prompt = (
  choices: PlayerChoicePrompt["choices"],
  extra: Partial<PlayerChoicePrompt> = {}
): PlayerChoicePrompt => ({
  promptType: "PLAYER_CHOICE",
  effectDescription: "",
  choices,
  ...extra,
});

const ids = (...list: string[]) =>
  list.map((id) => ({ id, label: id }));

describe("classifyPlayerChoice", () => {
  it("reads Top or Bottom and Active or Rested as binary, whatever the ids", () => {
    expect(
      classifyPlayerChoice(
        prompt([
          { id: "0", label: "Top" },
          { id: "1", label: "Bottom" },
        ])
      )
    ).toBe("binary");
    expect(
      classifyPlayerChoice(
        prompt([
          { id: "play-state:c1:ACTIVE", label: "Active" },
          { id: "play-state:c1:RESTED", label: "Rested" },
        ])
      )
    ).toBe("binary");
  });

  it("reads CHOOSE_VALUE ids as a number choice", () => {
    expect(
      classifyPlayerChoice(prompt(ids("choose-value:0", "choose-value:1")))
    ).toBe("number");
    expect(choiceValue("choose-value:7")).toBe(7);
    expect(choiceValue("7")).toBeNull();
  });

  it("splits option choices into effects and costs", () => {
    expect(
      classifyPlayerChoice(
        prompt(ids("0", "1"), { effectDescription: "[On Play] Choose one:" })
      )
    ).toBe("choose-effect");
    expect(
      classifyPlayerChoice(
        prompt(ids("0", "2"), { effectDescription: "Choose a cost to pay" })
      )
    ).toBe("choose-cost");
    expect(
      classifyPlayerChoice(
        prompt(ids("0", "1"), {
          effectDescription: "Select how to pay the cost",
        })
      )
    ).toBe("choose-cost");
  });

  it("reads the trigger-order prompt", () => {
    expect(
      classifyPlayerChoice(
        prompt(ids("c1:b1:0", "c2:b1:0", "done"), {
          effectDescription: "Choose which effect to activate first",
          confirmOrSkip: true,
        })
      )
    ).toBe("trigger-order");
  });

  it("leaves DON!! returns, rests, pregame and other orderings on the legacy dialog", () => {
    expect(
      classifyPlayerChoice(
        prompt(ids("0", "1"), { donReturn: { count: 1, sources: [] } })
      )
    ).toBe("legacy");
    expect(
      classifyPlayerChoice(
        prompt(ids("don-rest:1", "don-rest:2"), { confirmOrSkip: true })
      )
    ).toBe("legacy");
    expect(
      classifyPlayerChoice(
        prompt(
          [
            { id: "FIRST", label: "Top" },
            { id: "SECOND", label: "Bottom" },
          ],
          { source: "PREGAME" }
        )
      )
    ).toBe("legacy");
    expect(
      classifyPlayerChoice(
        prompt(ids("end-of-turn-obligation:0", "end-of-turn-obligation:1"))
      )
    ).toBe("legacy");
  });
});

describe("buttonChoiceCopy", () => {
  const topBottom = [
    { id: "0", label: "Top" },
    { id: "1", label: "Bottom" },
  ];

  it("uses the engine's short instruction as the headline", () => {
    expect(
      buttonChoiceCopy(
        prompt(
          [
            { id: "a", label: "Active" },
            { id: "r", label: "Rested" },
          ],
          { effectDescription: "Play Nami as Active or Rested?" }
        ),
        "binary"
      )
    ).toEqual({ headline: "Play Nami as Active or Rested" });
  });

  it("keeps card effect text as effect text under a plain headline", () => {
    const text =
      "[On Play] Add 1 card from the top or bottom of your Life cards to your hand.";
    expect(
      buttonChoiceCopy(prompt(topBottom, { effectDescription: text }), "binary")
    ).toEqual({ headline: "Choose the top or bottom", effectText: text });
    expect(
      buttonChoiceCopy(
        prompt(ids("choose-value:1"), {
          effectDescription:
            "[On Play] Choose a cost. Reveal 1 card from the top of your deck.",
        }),
        "number"
      ).headline
    ).toBe("Choose a cost");
  });
});
