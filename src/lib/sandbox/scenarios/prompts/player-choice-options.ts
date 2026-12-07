// Interactive scenarios for "Choose one" option cards in the board center
// (OPT-1094, Prompt Spec §6.6). Choice ids are the option's printed index;
// the worker leaves out an option that cannot be chosen, so the third
// bullet of the effect text comes back dimmed.

import type { Scenario } from "../types";
import { playerChoiceThreeOptionsScenario as base } from "./player-choice-3-options";

const EFFECT_CHOICES = [
  { id: "0", label: "Rest a Character" },
  { id: "1", label: "Draw 1 card" },
];

export const playerChoiceChooseOneScenario: Scenario = {
  ...base,
  id: "player-choice-choose-one",
  title: "Choose one (option cards)",
  description:
    "A CHOICE between effects as option cards over a dimmed board. A click commits. The third option cannot be chosen, so it is dimmed with its reason in a tooltip.",
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "PLAYER_CHOICE",
        sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
        effectDescription:
          "[On Play] Choose one:\n• Rest up to 1 of your opponent's Characters with a cost of 4 or less.\n• Draw 1 card.\n• Trash 2 cards from your hand: K.O. up to 1 of your opponent's Characters.",
        choices: EFFECT_CHOICES,
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["PLAYER_CHOICE"],
    predicate: (action) =>
      action.type === "PLAYER_CHOICE" &&
      EFFECT_CHOICES.some((choice) => choice.id === action.choiceId),
    hint: "Click an option card",
  },
};

const COST_CHOICES = [
  { id: "0", label: "Trash 1 card from your hand" },
  { id: "1", label: "Turn 1 card from the top of your Life cards face-up" },
];

export const playerChoiceChooseCostScenario: Scenario = {
  ...base,
  id: "player-choice-choose-cost",
  title: "Choose a cost to pay (option cards)",
  description:
    "CHOOSE_ONE_COST as option cards. A click only selects; Confirm in the modal pays the selected cost.",
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "PLAYER_CHOICE",
        sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
        effectDescription: "Choose a cost to pay",
        choices: COST_CHOICES,
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["PLAYER_CHOICE"],
    predicate: (action) =>
      action.type === "PLAYER_CHOICE" &&
      COST_CHOICES.some((choice) => choice.id === action.choiceId),
    hint: "Select a cost, then Confirm",
  },
};
