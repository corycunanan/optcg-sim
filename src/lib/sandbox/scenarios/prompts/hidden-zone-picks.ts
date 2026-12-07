// Interactive scenarios for hidden-zone picks (OPT-1093, Prompt Spec §6.2):
// the cards open in the board center while the effect modal keeps the
// headline and buttons.
// - look-top-5-pick: five cards fan out of the deck (OPT-1056), then the
//   ARRANGE_TOP_CARDS prompt answers in that fan: up to 1 of 3 eligible
//   cards, then the order step for the rest.
// - trash-pick: up to 1 Character with a cost of 4 or less from a 6-card
//   trash, in the fan with eligibility labels.

import type {
  CardInstance,
  GameEvent,
  TurnState,
} from "@shared/game-types";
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

const TOP_IDS = ["OP01-030", "OP01-025", "P-028", "OP05-010", "ST01-006"];

const ME_DECK: CardInstance[] = [
  ...TOP_IDS.map((cardId, i) =>
    makeCard({ instanceId: `p0-look-${i}`, cardId, zone: "DECK", controller: 0 }),
  ),
  ...Array.from({ length: 10 }, (_, i) =>
    makeCard({ instanceId: `p0-deck-${i}`, cardId: "OP01-010", zone: "DECK", controller: 0 }),
  ),
];

const ME_HAND: CardInstance[] = ["OP01-010", "ST01-006", "OP11-003"].map(
  (cardId, i) => makeCard({ instanceId: `p0-hand-${i}`, cardId, zone: "HAND", controller: 0 }),
);

const ME_TRASH: CardInstance[] = [
  "OP01-025",
  "OP05-010",
  "OP01-030",
  "ST01-006",
  "P-028",
  "OP01-010",
].map((cardId, i) =>
  makeCard({ instanceId: `p0-trash-${i}`, cardId, zone: "TRASH", controller: 0 }),
);

const OPP_HAND: CardInstance[] = Array.from({ length: 5 }, (_, i) =>
  makeCard({ instanceId: `p1-hand-${i}`, cardId: "hidden", zone: "HAND", controller: 1 }),
);

function baseState(trash: CardInstance[] = []) {
  return {
    myIndex: 0 as const,
    turn: TURN,
    players: [
      playerSlot({
        playerId: "p0",
        leader: makeCard({ instanceId: "p0-leader", cardId: "OP01-001", zone: "LEADER", controller: 0 }),
        hand: ME_HAND,
        deck: ME_DECK,
        trash,
        life: makeLifeStack({ count: 5, cardId: "OP01-001", prefix: "p0-life" }),
        donCostArea: makeDonStack({ count: 4, prefix: "p0-don" }),
        donDeck: makeDonStack({ count: 6, prefix: "p0-don-deck" }),
      }),
      playerSlot({
        playerId: "p1",
        leader: makeCard({ instanceId: "p1-leader", cardId: "OP01-060", zone: "LEADER", controller: 1 }),
        hand: OPP_HAND,
        life: makeLifeStack({ count: 5, cardId: "OP01-060", prefix: "p1-life" }),
        donCostArea: makeDonStack({ count: 4, prefix: "p1-don" }),
        donDeck: makeDonStack({ count: 6, prefix: "p1-don-deck" }),
      }),
    ] as [ReturnType<typeof playerSlot>, ReturnType<typeof playerSlot>],
  };
}

const myLook: GameEvent = {
  type: "DECK_TOP_LOOKED",
  playerIndex: 0,
  timestamp: 1,
  payload: {
    count: 5,
    cards: ME_DECK.slice(0, 5).map((card) => ({ instanceId: card.instanceId, cardId: card.cardId })),
  },
};

const LOOK_VALID = [ME_DECK[1].instanceId, ME_DECK[3].instanceId, ME_DECK[4].instanceId];

export const lookTopFivePickScenario: Scenario = {
  id: "look-top-5-pick",
  title: "Look at top 5: pick and order",
  category: "prompts",
  description:
    "Five cards fan out of the deck, then the pick answers in the fan: up to 1 of the 3 eligible cards, each labelled, then drag to order the rest. Look at board hides the fan and brings it back.",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", "OP01-010", "OP11-003", ...TOP_IDS],
  initialState: baseState(),
  script: [
    { type: "event", event: myLook, delayMs: 300 },
    { type: "wait", ms: 1600 },
    {
      type: "prompt",
      prompt: {
        promptType: "ARRANGE_TOP_CARDS",
        cards: ME_DECK.slice(0, 5),
        sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
        actionLabel: "Search Deck",
        effectDescription:
          "Look at 5 cards from the top of your deck; reveal up to 1 card and add it to your hand. Then, place the rest at the bottom of your deck in any order.",
        canSendToBottom: true,
        restDestination: "BOTTOM",
        validTargets: LOOK_VALID,
        maxKeep: 1,
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["ARRANGE_TOP_CARDS"],
    predicate: (action) =>
      action.type === "ARRANGE_TOP_CARDS" &&
      (action.keptCardInstanceIds ?? []).every((id) => LOOK_VALID.includes(id)),
    hint: "Pick up to one eligible card, then order the rest",
  },
};

const TRASH_VALID = [ME_TRASH[0].instanceId, ME_TRASH[1].instanceId, ME_TRASH[3].instanceId];

export const trashPickScenario: Scenario = {
  id: "trash-pick",
  title: "Pick from the trash (fan)",
  category: "prompts",
  description:
    "Add up to 1 Character with a cost of 4 or less from your trash to your hand. The six trash cards come out of the trash into the fan, each labelled; the modal keeps the copy and buttons.",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", "OP01-010", "OP11-003", ...TOP_IDS],
  initialState: baseState(ME_TRASH),
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "SELECT_TARGET",
        cards: ME_TRASH,
        validTargets: TRASH_VALID,
        sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
        effectDescription:
          "Add up to 1 Character card with a cost of 4 or less from your trash to your hand.",
        instruction: "Add up to 1 Character with a cost of 4 or less to your hand.",
        countMin: 0,
        countMax: 1,
        ctaLabel: "Confirm",
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["SELECT_TARGET"],
    predicate: (action) =>
      action.type === "SELECT_TARGET" &&
      action.selectedInstanceIds.every((id) => TRASH_VALID.includes(id)),
    hint: "Pick up to one eligible card from the trash",
  },
};
