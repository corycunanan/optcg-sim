// Interactive scenario: an effect gives 1 rested DON!! to your Leader or a
// Character (OPT-1121). The worker's `giveDon` says how many and in which
// state, so the rested DON!! in the cost area can be dragged onto a valid
// recipient; the drop answers the pick. Click to stage plus Confirm still
// works. A drop on a card that is not a recipient slides the DON!! back.

import type { TurnState } from "@shared/game-types";
import { makeCard, makeDonStack, makeLifeStack, playerSlot } from "../helpers";
import type { Scenario } from "../types";

const TURN: TurnState = {
  number: 3,
  activePlayerIndex: 0,
  phase: "MAIN",
  battleSubPhase: null,
  battle: null,
  oncePerTurnUsed: {},
  actionsPerformedThisTurn: [],
  deckHitZeroThisTurn: [false, false],
};

const LEADER = makeCard({
  instanceId: "p0-leader",
  cardId: "OP01-001",
  zone: "LEADER",
  controller: 0,
});
const CHAR_1 = makeCard({
  instanceId: "p0-char-1",
  cardId: "OP01-025",
  zone: "CHARACTER",
  controller: 0,
});
const CHAR_2 = makeCard({
  instanceId: "p0-char-2",
  cardId: "OP13-028",
  zone: "CHARACTER",
  controller: 0,
});
// Not a recipient: the effect gives to Characters with a cost of 5 or less.
const CHAR_3 = makeCard({
  instanceId: "p0-char-3",
  cardId: "OP01-025",
  zone: "CHARACTER",
  controller: 0,
  state: "RESTED",
});

const RECIPIENT_IDS: readonly string[] = [
  LEADER.instanceId,
  CHAR_1.instanceId,
  CHAR_2.instanceId,
];

export const giveDonDragScenario: Scenario = {
  id: "give-don-drag",
  title: "Give DON!! (drag one)",
  category: "prompts",
  description:
    "An effect gives up to 1 rested DON!! to your Leader or 1 of your Characters. Drag a rested DON!! from your cost area onto a recipient to give it at once, or click a recipient and Confirm. The rested Zoro is not a recipient: a drop there slides the DON!! back.",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-025", "OP13-028", "OP01-060"],
  initialState: {
    myIndex: 0,
    turn: TURN,
    players: [
      playerSlot({
        playerId: "p0",
        leader: LEADER,
        characters: [CHAR_1, CHAR_2, CHAR_3, null, null],
        life: makeLifeStack({ count: 4, cardId: "OP01-001", prefix: "p0-life" }),
        donCostArea: [
          ...makeDonStack({ count: 2, prefix: "p0-don-active" }),
          ...makeDonStack({ count: 3, prefix: "p0-don-rested", state: "RESTED" }),
        ],
        donDeck: makeDonStack({ count: 5, prefix: "p0-don-deck" }),
      }),
      playerSlot({
        playerId: "p1",
        leader: makeCard({
          instanceId: "p1-leader",
          cardId: "OP01-060",
          zone: "LEADER",
          controller: 1,
        }),
        life: makeLifeStack({ count: 5, cardId: "OP01-060", prefix: "p1-life" }),
        donCostArea: makeDonStack({ count: 4, prefix: "p1-don" }),
        donDeck: makeDonStack({ count: 6, prefix: "p1-don-deck" }),
      }),
    ],
  },
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "SELECT_TARGET",
        cards: [LEADER, CHAR_1, CHAR_2],
        sourceCard: { cardId: "OP01-025", instanceId: "p0-char-1" },
        validTargets: [...RECIPIENT_IDS],
        effectDescription:
          "Give up to 1 rested DON!! card to your Leader or 1 of your Characters with a cost of 5 or less.",
        countMin: 0,
        countMax: 1,
        ctaLabel: "Confirm",
        giveDon: { amount: 1, donState: "RESTED" },
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["SELECT_TARGET", "PASS"],
    predicate: (action) =>
      action.type === "PASS" ||
      (action.type === "SELECT_TARGET" &&
        action.selectedInstanceIds.length <= 1 &&
        action.selectedInstanceIds.every((id) => RECIPIENT_IDS.includes(id))),
    hint: "Drag a rested DON!! onto your Leader or a Character, or click one and Confirm",
  },
};
