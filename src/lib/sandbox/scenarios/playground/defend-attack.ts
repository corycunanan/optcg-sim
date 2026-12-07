// Playground scenario (OPT-1095, OPT-1099): the opponent's Usopp is
// attacking your Leader and you are the defender in the Block Step. The
// effect modal asks "Block with a [Blocker] Character?" (Pass + Confirm);
// Tony Tony.Chopper is your [Blocker]. After the Block Step the Counter Step
// runs in the modal with two Counter cards in hand. The real engine resolves
// every reply.

import type {
  BattleContext,
  CardInstance,
  TurnState,
} from "@shared/game-types";
import {
  makeCard,
  makeDonStack,
  makeLifeStack,
  playerSlot,
} from "../helpers";
import type { Scenario } from "../types";

const ATTACKER: CardInstance = makeCard({
  instanceId: "p1-char-usopp",
  cardId: "OP11-003",
  zone: "CHARACTER",
  controller: 1,
  state: "RESTED",
  turnPlayed: 1,
});

const MY_LEADER: CardInstance = makeCard({
  instanceId: "p0-leader",
  cardId: "OP01-001",
  zone: "LEADER",
  controller: 0,
});

const BATTLE: BattleContext = {
  step: "BLOCK_STEP",
  battleId: "battle-defend-1",
  attackerInstanceId: ATTACKER.instanceId,
  targetInstanceId: MY_LEADER.instanceId,
  attackerPower: 6000,
  defenderPower: 5000,
  counterPowerAdded: 0,
  blockerActivated: false,
};

const TURN: TurnState = {
  number: 4,
  activePlayerIndex: 1,
  phase: "MAIN",
  battleSubPhase: "BLOCK_STEP",
  battle: BATTLE,
  oncePerTurnUsed: {},
  actionsPerformedThisTurn: [],
  deckHitZeroThisTurn: [false, false],
};

export const defendAttackScenario: Scenario = {
  id: "defend-attack",
  title: "Defend an attack",
  category: "playground",
  description:
    "The opponent's Usopp attacks your Leader. Block with Tony Tony.Chopper or Pass, then play Counter cards or Pass. The real engine resolves each reply.",
  mode: "playground",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", "OP11-003", "ST01-006", "OP01-010", "OP02-033"],
  initialState: {
    myIndex: 0,
    turn: TURN,
    players: [
      playerSlot({
        playerId: "p0",
        leader: MY_LEADER,
        characters: [
          makeCard({
            instanceId: "p0-char-chopper",
            cardId: "ST01-006",
            zone: "CHARACTER",
            controller: 0,
            turnPlayed: 1,
          }),
          makeCard({
            instanceId: "p0-char-jinbe",
            cardId: "OP02-033",
            zone: "CHARACTER",
            controller: 0,
            turnPlayed: 1,
          }),
          null,
          null,
          null,
        ],
        hand: [
          makeCard({ instanceId: "p0-hand-usopp", cardId: "OP11-003", zone: "HAND", controller: 0 }),
          makeCard({ instanceId: "p0-hand-komachiyo", cardId: "OP01-010", zone: "HAND", controller: 0 }),
          makeCard({ instanceId: "p0-hand-zoro", cardId: "OP01-025", zone: "HAND", controller: 0 }),
        ],
        deck: Array.from({ length: 10 }, (_, i) =>
          makeCard({
            instanceId: `p0-deck-${i + 1}`,
            cardId: "OP01-010",
            zone: "DECK",
            controller: 0,
          }),
        ),
        life: makeLifeStack({ count: 4, cardId: "OP01-010", prefix: "p0-life" }),
        donCostArea: makeDonStack({ count: 3, prefix: "p0-don" }),
        donDeck: makeDonStack({ count: 7, prefix: "p0-don-deck" }),
      }),
      playerSlot({
        playerId: "p1",
        leader: makeCard({
          instanceId: "p1-leader",
          cardId: "OP01-060",
          zone: "LEADER",
          controller: 1,
        }),
        characters: [ATTACKER, null, null, null, null],
        deck: Array.from({ length: 10 }, (_, i) =>
          makeCard({
            instanceId: `p1-deck-${i + 1}`,
            cardId: "OP02-060",
            zone: "DECK",
            controller: 1,
          }),
        ),
        life: makeLifeStack({ count: 5, cardId: "OP01-060", prefix: "p1-life" }),
        donCostArea: makeDonStack({ count: 4, prefix: "p1-don" }),
        donDeck: makeDonStack({ count: 6, prefix: "p1-don-deck" }),
      }),
    ],
  },
};
