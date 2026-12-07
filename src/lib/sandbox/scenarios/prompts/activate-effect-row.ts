// Interactive scenario: "Activate an effect?" (OPT-1096, Prompt Spec §6.5).
// Three effects fired by one attack: the Leader's (required, no cost), a
// Character's (optional, with a cost: select, then Confirm) and a card in
// the trash (optional, "In trash" badge). Uses the worker's `triggerOrder`
// details (OPT-1108) on the trigger-order PLAYER_CHOICE.

import type { PromptOptions } from "@shared/game-types";
import type { TriggerOrderView } from "@/lib/game/trigger-order";
import { makeCard, playerSlot } from "../helpers";
import type { Scenario } from "../types";
import { playerChoiceThreeOptionsScenario as base } from "./player-choice-3-options";

const LEADER = "p0-leader:leader_buff:0";
const ZORO = "p0-char-1:zoro_attack:0";
const TRASHED = "p0-trash-1:ko_draw:0";

const triggerOrder: TriggerOrderView = {
  eventLabel: "Your opponent attacked",
  entries: [
    { choiceId: LEADER, cardId: "OP01-001", instanceId: "p0-leader", effectBlockId: "leader_buff", required: true, hasCost: false, zone: "LEADER" },
    { choiceId: ZORO, cardId: "OP01-025", instanceId: "p0-char-1", effectBlockId: "zoro_attack", required: false, hasCost: true, zone: "CHARACTER" },
    { choiceId: TRASHED, cardId: "OP01-030", effectBlockId: "ko_draw", required: false, hasCost: false, zone: "TRASH" },
  ],
};

const prompt = {
  promptType: "PLAYER_CHOICE",
  effectDescription: "Choose which effect to activate first",
  choices: [
    { id: LEADER, label: "Roronoa Zoro: Your Leader gains +1000 power during this battle." },
    { id: ZORO, label: "Roronoa Zoro: You may rest 1 DON!!: K.O. up to 1 of your opponent's Characters with a cost of 2 or less." },
    { id: TRASHED, label: "In Two Years!! At the Sabaody Archipelago!!: You may draw 1 card." },
  ],
  confirmOrSkip: true,
  triggerOrder,
} as PromptOptions;

const [me, opp] = base.initialState.players ?? [];

export const activateEffectRowScenario: Scenario = {
  ...base,
  id: "activate-effect-row",
  title: "Activate an effect? (row of tiles)",
  description:
    "Three effects from one attack as a row of source cards in the board center: a required Leader effect (click activates), a Character effect with a cost (select, then Confirm) and a card in the trash. Skip appears only once no required effect is left.",
  initialState: {
    ...base.initialState,
    players: [
      {
        ...me,
        ...playerSlot({
          playerId: "p0",
          leader: me?.leader ?? makeCard({ instanceId: "p0-leader", cardId: "OP01-001", zone: "LEADER", controller: 0 }),
          characters: [
            makeCard({ instanceId: "p0-char-1", cardId: "OP01-025", zone: "CHARACTER", controller: 0 }),
            null,
            null,
            null,
            null,
          ],
          trash: [
            makeCard({ instanceId: "p0-trash-1", cardId: "OP01-030", zone: "TRASH", controller: 0 }),
          ],
          life: me?.life,
          deck: me?.deck,
          donCostArea: me?.donCostArea,
          donDeck: me?.donDeck,
        }),
      },
      opp!,
    ],
  },
  script: [{ type: "prompt", prompt }],
  expectedResponse: {
    allowedActionTypes: ["PLAYER_CHOICE"],
    predicate: (action) =>
      action.type === "PLAYER_CHOICE" &&
      [LEADER, ZORO, TRASHED].includes(action.choiceId),
    hint: "Click the Leader, or select Zoro and Confirm",
  },
};
