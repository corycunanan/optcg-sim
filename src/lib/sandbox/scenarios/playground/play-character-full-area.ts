// Playground scenario (OPT-1083): the Character area is full. Dragging the
// Character in hand onto one of the five opens the interruption dialog
// ("Trash [Name] to play [Name]?"). Confirm sends PLAY_CARD with that slot
// as `position` and the real engine trashes the replaced card (rule
// 3-7-6-1); Back returns the card to the hand and sends nothing.

import type { CardInstance, TurnState } from "@shared/game-types";
import {
  makeCard,
  makeDonStack,
  makeLifeStack,
  playerSlot,
} from "../helpers";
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

const FIELD_IDS = ["OP01-010", "ST01-006", "P-028", "OP01-036", "OP02-033"];

const field: CardInstance[] = FIELD_IDS.map((cardId, i) =>
  makeCard({
    instanceId: `p0-char-${i + 1}`,
    cardId,
    zone: "CHARACTER",
    controller: 0,
    turnPlayed: 1,
  }),
);

export const playCharacterFullAreaScenario: Scenario = {
  id: "play-character-full-area",
  title: "Play Character (area full)",
  category: "playground",
  description:
    "Your Character area is full. Drag Roronoa Zoro onto one of your Characters: a dialog asks to trash that one card. Confirm plays Zoro in its slot; Back returns him to your hand.",
  mode: "playground",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", "OP01-025", ...FIELD_IDS],
  initialState: {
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
        characters: field,
        hand: [
          makeCard({
            instanceId: "p0-hand-zoro",
            cardId: "OP01-025",
            zone: "HAND",
            controller: 0,
          }),
        ],
        deck: Array.from({ length: 10 }, (_, i) =>
          makeCard({
            instanceId: `p0-deck-${i + 1}`,
            cardId: "OP01-010",
            zone: "DECK",
            controller: 0,
          }),
        ),
        life: makeLifeStack({ count: 5, cardId: "OP01-001", prefix: "p0-life" }),
        donCostArea: makeDonStack({ count: 5, prefix: "p0-don" }),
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
        deck: Array.from({ length: 10 }, (_, i) =>
          makeCard({
            instanceId: `p1-deck-${i + 1}`,
            cardId: "OP02-060",
            zone: "DECK",
            controller: 1,
          }),
        ),
        life: makeLifeStack({ count: 5, cardId: "OP01-060", prefix: "p1-life" }),
        donDeck: makeDonStack({ count: 10, prefix: "p1-don-deck" }),
      }),
    ],
  },
};
