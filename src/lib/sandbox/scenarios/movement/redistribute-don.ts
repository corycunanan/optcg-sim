// Interactive scenario: a REDISTRIBUTE_DON prompt with two characters as
// valid sources and targets (Prompt Spec §8). Up to 2: stage given DON!! by
// clicking, Confirm, pick the Character, Confirm (OPT-1106). The "up to 1"
// variant also lets one given DON!! be dragged onto the other Character,
// which commits on drop (OPT-1107). Skip and Confirm both send a
// REDISTRIBUTE_DON action, so either path advances the runner.

import type { CardInstance, DonInstance, TurnState } from "@shared/game-types";
import {
  makeCard,
  makeDonStack,
  makeLifeStack,
  playerSlot,
} from "../helpers";
import type { Scenario } from "../types";

const TURN: TurnState = {
  number: 1,
  activePlayerIndex: 0,
  phase: "MAIN",
  battleSubPhase: null,
  battle: null,
  oncePerTurnUsed: {},
  actionsPerformedThisTurn: [],
  deckHitZeroThisTurn: [false, false],
};

const SOURCE_CHARACTER: CardInstance = {
  instanceId: "p0-char-source",
  cardId: "OP13-028",
  zone: "CHARACTER",
  state: "ACTIVE",
  attachedDon: [
    { instanceId: "p0-don-attached-1", state: "ACTIVE", attachedTo: "p0-char-source" },
    { instanceId: "p0-don-attached-2", state: "ACTIVE", attachedTo: "p0-char-source" },
    { instanceId: "p0-don-attached-3", state: "ACTIVE", attachedTo: "p0-char-source" },
  ],
  turnPlayed: null,
  controller: 0,
  owner: 0,
};

const TARGET_CHARACTER: CardInstance = {
  instanceId: "p0-char-target",
  cardId: "OP01-025",
  zone: "CHARACTER",
  state: "ACTIVE",
  attachedDon: [
    { instanceId: "p0-don-attached-4", state: "ACTIVE", attachedTo: "p0-char-target" },
  ],
  turnPlayed: null,
  controller: 0,
  owner: 0,
};

// Cost-area DON. Mix of unattached (active) tokens that aren't part of the
// redistribute pool — the overlay should leave these alone.
const COST_AREA_DON: DonInstance[] = makeDonStack({
  count: 2,
  prefix: "p0-don-cost",
});

const VALID_SOURCE_IDS = [SOURCE_CHARACTER.instanceId, TARGET_CHARACTER.instanceId];
const VALID_TARGET_IDS = VALID_SOURCE_IDS;

export const redistributeDonScenario: Scenario = {
  id: "redistribute-don",
  title: "Redistribute DON",
  category: "movement",
  description:
    "Two of your Characters share four DON!! between them. Move up to 2: select given DON!!, Confirm, then pick the Character and Confirm, or Skip.",
  inputMode: "interactive",
  cardsUsed: ["OP01-031", "OP13-028", "OP01-025"],
  initialState: {
    myIndex: 0,
    turn: TURN,
    players: [
      playerSlot({
        playerId: "p0",
        leader: makeCard({
          instanceId: "p0-leader",
          cardId: "OP01-031",
          zone: "LEADER",
          controller: 0,
        }),
        characters: [SOURCE_CHARACTER, TARGET_CHARACTER, null, null, null],
        deck: Array.from({ length: 10 }, (_, i) =>
          makeCard({
            instanceId: `p0-deck-${i + 1}`,
            cardId: "OP01-036",
            zone: "DECK",
            controller: 0,
          }),
        ),
        life: makeLifeStack({ count: 5, cardId: "OP01-031", prefix: "p0-life" }),
        donCostArea: COST_AREA_DON,
        donDeck: makeDonStack({ count: 4, prefix: "p0-don-deck" }),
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
        donDeck: makeDonStack({ count: 10, prefix: "p1-don-deck" }),
      }),
    ],
  },
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "REDISTRIBUTE_DON",
        validSourceCardIds: VALID_SOURCE_IDS,
        validTargetCardIds: VALID_TARGET_IDS,
        maxTransfers: 2,
        effectDescription: "Move up to 2 DON between your Characters.",
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["REDISTRIBUTE_DON"],
    // Skip sends `transfers: []`; Confirm sends a non-empty list. Both are
    // valid completion paths for this scenario.
    predicate: (action) => action.type === "REDISTRIBUTE_DON",
    hint: "Select given DON!!, Confirm, pick a Character, Confirm, or Skip.",
  },
};

/** Up to 1: one DON!! and one recipient answer it, so a drag commits. */
export const redistributeDonDragScenario: Scenario = {
  ...redistributeDonScenario,
  id: "redistribute-don-drag",
  title: "Redistribute DON (drag one)",
  description:
    "Move up to 1 given DON!!. Drag one DON!! from under a Character onto the other Character to move it at once, or click to stage it and Confirm.",
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "REDISTRIBUTE_DON",
        validSourceCardIds: VALID_SOURCE_IDS,
        validTargetCardIds: VALID_TARGET_IDS,
        maxTransfers: 1,
        effectDescription: "Move up to 1 DON between your Characters.",
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["REDISTRIBUTE_DON"],
    predicate: (action) => action.type === "REDISTRIBUTE_DON",
    hint: "Drag one given DON!! onto the other Character.",
  },
};
