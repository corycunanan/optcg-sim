// Interactive scenarios for the button choices that answer in the top-center
// effect modal (OPT-777, Prompt Spec §6.6): Top or Bottom, and "Choose a
// number" with one button per value. One click commits.

import type { Scenario } from "../types";
import { playerChoiceThreeOptionsScenario as base } from "./player-choice-3-options";

const TOP_BOTTOM = [
  { id: "0", label: "Top" },
  { id: "1", label: "Bottom" },
];

export const playerChoiceTopBottomScenario: Scenario = {
  ...base,
  id: "player-choice-top-bottom",
  title: "Player Choice (Top or Bottom)",
  description:
    "Top or Bottom as two buttons in the effect modal. One click sends PLAYER_CHOICE with that end's id.",
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "PLAYER_CHOICE",
        sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
        effectDescription:
          "Choose top or bottom of your deck for the placed cards",
        choices: TOP_BOTTOM,
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["PLAYER_CHOICE"],
    predicate: (action) =>
      action.type === "PLAYER_CHOICE" &&
      TOP_BOTTOM.some((choice) => choice.id === action.choiceId),
    hint: "Click Top or Bottom",
  },
};

const VALUES = Array.from({ length: 11 }, (_, value) => ({
  id: `choose-value:${value}`,
  label: String(value),
}));

export const playerChoiceNumberScenario: Scenario = {
  ...base,
  id: "player-choice-number",
  title: "Player Choice (choose a number)",
  description:
    "CHOOSE_VALUE from 0 to 10 as one button per value in the effect modal. One click commits.",
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "PLAYER_CHOICE",
        sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
        effectDescription:
          "[On Play] Choose a cost. Reveal 1 card from the top of your deck. If it has the chosen cost, add it to your hand.",
        choices: VALUES,
        source: "EFFECT",
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["PLAYER_CHOICE"],
    predicate: (action) =>
      action.type === "PLAYER_CHOICE" &&
      VALUES.some((choice) => choice.id === action.choiceId),
    hint: "Click a number",
  },
};
