// Spectator scenario: changed power on the board (Prompt Spec §5 "Power",
// §7.4; OPT-1120). Raised power shows a green ▲, lowered a red ▼, on the
// card's edge that faces the middle of the board. Unchanged power has no tag.
// Rested cards keep the tag on their visible edge.

import type { CardInstance, TurnState } from "@shared/game-types";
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

function powered(
  instanceId: string,
  cardId: string,
  controller: 0 | 1,
  basePower: number,
  effectivePower: number,
  state: CardInstance["state"] = "ACTIVE",
  zone: CardInstance["zone"] = "CHARACTER",
  don = 0,
): CardInstance {
  return {
    ...makeCard({
      instanceId,
      cardId,
      zone,
      controller,
      state,
      attachedDon: makeDonStack({
        count: don,
        prefix: `${instanceId}-don`,
        attachedTo: instanceId,
      }),
    }),
    basePower,
    effectivePower,
    powerDelta: effectivePower - basePower - don * 1000,
  };
}

export const boardPowerMarksScenario: Scenario = {
  id: "board-power-marks",
  title: "Changed power on the board",
  category: "effects",
  description:
    "Raised power shows a green ▲ and lowered power a red ▼ on the card's edge facing the middle of the board, for both players. Unchanged power shows nothing. Hover a card: the tooltip uses the same marks.",
  inputMode: "spectator",
  cardsUsed: ["OP01-001", "OP01-060", "OP01-025", "OP13-028"],
  initialState: {
    myIndex: 0,
    turn: TURN,
    players: [
      playerSlot({
        playerId: "p0",
        leader: powered("p0-leader", "OP01-001", 0, 5000, 7000, "ACTIVE", "LEADER", 2),
        characters: [
          powered("p0-c1", "OP01-025", 0, 5000, 10000),
          powered("p0-c2", "OP13-028", 0, 12000, 12000),
          powered("p0-c3", "OP01-025", 0, 5000, 3000, "RESTED"),
          null,
          null,
        ],
        life: makeLifeStack({ count: 4, cardId: "OP01-001", prefix: "p0-life" }),
        donCostArea: makeDonStack({ count: 3, prefix: "p0-don" }),
        donDeck: makeDonStack({ count: 3, prefix: "p0-don-deck" }),
      }),
      playerSlot({
        playerId: "p1",
        leader: powered("p1-leader", "OP01-060", 1, 5000, 5000, "ACTIVE", "LEADER"),
        characters: [
          powered("p1-c1", "OP01-025", 1, 5000, 3000),
          powered("p1-c2", "OP13-028", 1, 12000, 13000, "RESTED"),
          powered("p1-c3", "OP01-025", 1, 5000, 5000),
          null,
          null,
        ],
        life: makeLifeStack({ count: 5, cardId: "OP01-060", prefix: "p1-life" }),
        donCostArea: makeDonStack({ count: 4, prefix: "p1-don" }),
        donDeck: makeDonStack({ count: 2, prefix: "p1-don-deck" }),
      }),
    ],
  },
  script: [{ type: "checkpoint", label: "Changed power at rest" }],
};
