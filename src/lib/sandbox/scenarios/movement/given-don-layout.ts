// Spectator scenario: DON!! given to cards at rest (Prompt Spec §8,
// OPT-1084). Each given DON!! is a card tucked under its card, peeking past
// its right edge (the opponent's past their left), with a ×N count. Rested
// cards show theirs below (the opponent's above). 1, 2, 3 and 6 DON!! show
// the stack spacing.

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

function host(
  instanceId: string,
  cardId: string,
  controller: 0 | 1,
  don: number,
  state: CardInstance["state"] = "ACTIVE",
  zone: CardInstance["zone"] = "CHARACTER",
): CardInstance {
  return makeCard({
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
  });
}

export const givenDonLayoutScenario: Scenario = {
  id: "given-don-layout",
  title: "Given DON!! at rest",
  category: "movement",
  description:
    "DON!! given to cards sit tucked under them, peeking past the right edge (the opponent's past their left), with an always-visible ×N count. Rested cards show their DON!! below (the opponent's above). Hover a stack for its tooltip.",
  inputMode: "spectator",
  cardsUsed: ["OP01-001", "OP01-060", "OP01-025", "OP13-028"],
  initialState: {
    myIndex: 0,
    turn: TURN,
    players: [
      playerSlot({
        playerId: "p0",
        leader: host("p0-leader", "OP01-001", 0, 1, "ACTIVE", "LEADER"),
        characters: [
          host("p0-c1", "OP01-025", 0, 3),
          host("p0-c2", "OP13-028", 0, 6),
          host("p0-c3", "OP01-025", 0, 2, "RESTED"),
          host("p0-c4", "OP13-028", 0, 0),
          null,
        ],
        life: makeLifeStack({ count: 4, cardId: "OP01-001", prefix: "p0-life" }),
        donCostArea: makeDonStack({ count: 2, prefix: "p0-don" }),
        donDeck: makeDonStack({ count: 0, prefix: "p0-don-deck" }),
      }),
      playerSlot({
        playerId: "p1",
        leader: host("p1-leader", "OP01-060", 1, 2, "RESTED", "LEADER"),
        characters: [
          host("p1-c1", "OP01-025", 1, 1),
          host("p1-c2", "OP13-028", 1, 4, "RESTED"),
          null,
          null,
          null,
        ],
        life: makeLifeStack({ count: 5, cardId: "OP01-060", prefix: "p1-life" }),
        donCostArea: makeDonStack({ count: 3, prefix: "p1-don" }),
        donDeck: makeDonStack({ count: 0, prefix: "p1-don-deck" }),
      }),
    ],
  },
  script: [{ type: "checkpoint", label: "Given DON!! at rest" }],
};
