// Playground scenarios (OPT-1172..1174): your turn, with two Usopps ready to
// attack. Drag one onto the opponent's rested Komachiyo or their Leader; the
// opponent answers the Block and Counter Steps on their own, so the chevron
// arrow, the strike and the K.O. or damage play out on the board. In the
// Blocker version, Tony Tony.Chopper blocks every attack.

import type { TurnState } from "@shared/game-types";
import {
  makeCard,
  makeDonStack,
  makeLifeStack,
  playerSlot,
} from "../helpers";
import type { PartialGameState, Scenario } from "../types";

const TURN: TurnState = {
  number: 4,
  activePlayerIndex: 0,
  phase: "MAIN",
  battleSubPhase: null,
  battle: null,
  oncePerTurnUsed: {},
  actionsPerformedThisTurn: [],
  deckHitZeroThisTurn: [false, false],
};

const deck = (prefix: string, cardId: string, controller: 0 | 1) =>
  Array.from({ length: 10 }, (_, i) =>
    makeCard({
      instanceId: `${prefix}-${i + 1}`,
      cardId,
      zone: "DECK",
      controller,
    }),
  );

const INITIAL_STATE: PartialGameState = {
  myIndex: 0,
  turn: TURN,
  players: [
    playerSlot({
      playerId: "p0",
      leader: makeCard({
        instanceId: "p0-leader",
        cardId: "OP01-001",
        zone: "LEADER",
        controller: 0,
      }),
      characters: [
        null,
        makeCard({
          instanceId: "p0-char-usopp-1",
          cardId: "OP11-003",
          zone: "CHARACTER",
          controller: 0,
          turnPlayed: 1,
        }),
        null,
        makeCard({
          instanceId: "p0-char-usopp-2",
          cardId: "OP11-003",
          zone: "CHARACTER",
          controller: 0,
          turnPlayed: 1,
        }),
        null,
      ],
      deck: deck("p0-deck", "OP01-010", 0),
      life: makeLifeStack({ count: 4, cardId: "OP01-010", prefix: "p0-life" }),
      donCostArea: makeDonStack({ count: 4, prefix: "p0-don" }),
      donDeck: makeDonStack({ count: 6, prefix: "p0-don-deck" }),
    }),
    playerSlot({
      playerId: "p1",
      leader: makeCard({
        instanceId: "p1-leader",
        cardId: "OP01-060",
        zone: "LEADER",
        controller: 1,
      }),
      characters: [
        null,
        makeCard({
          instanceId: "p1-char-komachiyo",
          cardId: "OP01-010",
          zone: "CHARACTER",
          controller: 1,
          state: "RESTED",
          turnPlayed: 1,
        }),
        null,
        makeCard({
          instanceId: "p1-char-chopper",
          cardId: "ST01-006",
          zone: "CHARACTER",
          controller: 1,
          turnPlayed: 1,
        }),
        null,
      ],
      deck: deck("p1-deck", "OP02-060", 1),
      life: makeLifeStack({ count: 5, cardId: "OP01-010", prefix: "p1-life" }),
      donCostArea: makeDonStack({ count: 4, prefix: "p1-don" }),
      donDeck: makeDonStack({ count: 6, prefix: "p1-don-deck" }),
    }),
  ],
};

export const attackPlaygroundScenario: Scenario = {
  id: "attack-playground",
  title: "Attack with the chevron arrow",
  category: "playground",
  description:
    "Drag an Usopp onto the opponent's rested Komachiyo or their Leader. The opponent passes the Block and Counter Steps, so the arrow, the strike and the K.O. or damage play out.",
  mode: "playground",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", "OP11-003", "OP01-010", "ST01-006", "OP02-060"],
  initialState: INITIAL_STATE,
  opponentAutoplay: { delayMs: 900 },
};

export const attackBlockedPlaygroundScenario: Scenario = {
  ...attackPlaygroundScenario,
  id: "attack-blocked-playground",
  title: "Attack into a Blocker",
  description:
    "Drag an Usopp onto the opponent's Leader. Tony Tony.Chopper blocks, the arrow swings to it, and the strike K.O.s it.",
  opponentAutoplay: { delayMs: 900, blockWith: "p1-char-chopper" },
};
