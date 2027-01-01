import { describe, expect, it } from "vitest";
import type { PromptOptions } from "@shared/game-types";
import {
  getPromptAnnouncement,
  turnBarLabel,
  turnBarPhaseLabel,
  turnSides,
} from "./turn-controls";

describe("getPromptAnnouncement", () => {
  it("announces modal prompt arrivals and hidden state", () => {
    const prompt = {
      promptType: "PLAYER_CHOICE",
    } as PromptOptions;

    expect(getPromptAnnouncement(prompt)).toBe(
      "Action required. player choice.",
    );
    expect(getPromptAnnouncement(prompt, undefined, undefined, true)).toBe(
      "Action required. player choice prompt hidden. Show the prompt to respond.",
    );
  });

  it("announces selection state without implying submission", () => {
    expect(
      getPromptAnnouncement(
        null,
        undefined,
        {
          effectDescription: "Choose a Character",
          countLabel: "Choose 1",
          selectedCount: 1,
          aggregateLabel: null,
          canConfirm: true,
          canSkip: false,
          onConfirm: () => {},
          onSkip: () => {},
        },
      ),
    ).toBe("Action required. Choose a Character. 1 selected.");
  });

  it("announces blocker selection changes", () => {
    expect(
      getPromptAnnouncement(null, {
        selectedBlockerId: null,
        onBlock: () => {},
      }),
    ).toBe("Action required. Choose a blocker or skip.");
    expect(
      getPromptAnnouncement(null, {
        selectedBlockerId: "blocker-1",
        onBlock: () => {},
      }),
    ).toBe("Action required. Blocker selected. Confirm block or skip.");
  });
});

describe("turn labels (OPT-1070)", () => {
  it("names the battle step in battle, else the turn phase", () => {
    expect(turnBarPhaseLabel("MAIN", null)).toBe("MAIN PHASE");
    expect(turnBarPhaseLabel("DON", null)).toBe("DON!! PHASE");
    expect(turnBarPhaseLabel("MAIN", "COUNTER_STEP")).toBe("COUNTER STEP");
    expect(turnBarPhaseLabel("", null)).toBe("");
  });

  it("reads whose turn, the phase and the turn number in one label", () => {
    const sides = turnSides({
      spectator: false,
      isMyTurn: true,
      activePlayerIndex: 0,
      bottomPlayerIndex: 0,
    });
    expect(
      turnBarLabel({ whose: sides.whose, phaseLabel: "MAIN PHASE", turnNumber: 3 }),
    ).toBe("Your turn, Main Phase, turn 3");
    expect(
      turnBarLabel({ whose: "Opponent's turn", phaseLabel: "DON!! PHASE", turnNumber: 4 }),
    ).toBe("Opponent's turn, DON!! Phase, turn 4");
  });

  it("puts the viewer on the switch's left, and Players by number for a spectator", () => {
    expect(
      turnSides({ spectator: false, isMyTurn: false, activePlayerIndex: 1, bottomPlayerIndex: 0 }),
    ).toMatchObject({ bottomActive: false, whose: "Opponent's turn" });
    expect(
      turnSides({ spectator: true, isMyTurn: false, activePlayerIndex: 1, bottomPlayerIndex: 1 }),
    ).toEqual({
      bottomActive: true,
      labels: ["Player 2", "Player 1"],
      whose: "Player 2's turn",
    });
  });
});
