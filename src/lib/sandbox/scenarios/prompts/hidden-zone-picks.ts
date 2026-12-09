// Interactive scenarios for hidden-zone picks (OPT-1093, Prompt Spec §6.2):
// the cards open in the board center while the effect modal keeps the
// headline and buttons.
// - look-top-5-pick: five cards fan out of the deck (OPT-1056), then the
//   ARRANGE_TOP_CARDS prompt answers in that fan: up to 1 of 3 eligible
//   cards, then the order step for the rest.
// - trash-pick: up to 1 Character with a cost of 4 or less from a 6-card
//   trash, in the fan with eligibility labels.
// - trash-grid-pick, deck-search-grid: more than 7 cards open in the
//   scrolling grid (OPT-1097).
// - hand-or-trash-pick, deck-and-trash-pick: picks across two zones
//   (OPT-1100, Prompt Spec §6.3).
// - blind-hand-pick: trash 1 face-down card from the opponent's 9-card
//   hand, in two rows of the fan (OPT-1098).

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

function baseState(
  trash: CardInstance[] = [],
  {
    hand = ME_HAND,
    deck = ME_DECK,
    leaderId = "OP01-001",
    oppHand = OPP_HAND,
  }: {
    hand?: CardInstance[];
    deck?: CardInstance[];
    leaderId?: string;
    oppHand?: CardInstance[];
  } = {},
) {
  return {
    myIndex: 0 as const,
    turn: TURN,
    players: [
      playerSlot({
        playerId: "p0",
        leader: makeCard({ instanceId: "p0-leader", cardId: leaderId, zone: "LEADER", controller: 0 }),
        hand,
        deck,
        trash,
        life: makeLifeStack({ count: 5, cardId: "OP01-001", prefix: "p0-life" }),
        donCostArea: makeDonStack({ count: 4, prefix: "p0-don" }),
        donDeck: makeDonStack({ count: 6, prefix: "p0-don-deck" }),
      }),
      playerSlot({
        playerId: "p1",
        leader: makeCard({ instanceId: "p1-leader", cardId: "OP01-060", zone: "LEADER", controller: 1 }),
        hand: oppHand,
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
    "Five cards fly out of the deck and turn face-up on the way while the modal opens, then the pick answers in the fan: up to 1 of the 3 eligible cards, each labelled, then drag to order the rest. Look at board hides the fan and brings it back.",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", "OP01-010", "OP11-003", ...TOP_IDS],
  initialState: baseState(),
  script: [
    // The prompt opens with the look, as in a game: one beat (OPT-1128).
    { type: "event", event: myLook, delayMs: 300 },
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

// OPT-1097: picks of more than 7 cards open in the scrolling grid.

const BIG_TRASH_IDS = [
  "OP01-025", "OP01-030", "OP05-010", "OP09-060", "P-028", "OP11-003", "OP01-010",
  "ST01-006", "OP02-060", "OP03-052", "OP01-036", "OP02-033", "OP01-030", "OP09-025",
];
const BIG_TRASH: CardInstance[] = BIG_TRASH_IDS.map((cardId, i) =>
  makeCard({ instanceId: `p0-trash-big-${i}`, cardId, zone: "TRASH", controller: 0 }),
);
// Characters with a cost of 4 or less.
const BIG_TRASH_VALID = BIG_TRASH.filter((card) =>
  ["OP01-025", "OP05-010", "P-028", "OP01-010", "ST01-006", "OP02-060", "OP03-052", "OP01-036", "OP02-033", "OP09-025"].includes(card.cardId),
).map((card) => card.instanceId);

export const trashGridPickScenario: Scenario = {
  id: "trash-grid-pick",
  title: "Pick from a large trash (grid)",
  category: "prompts",
  description:
    "Add up to 1 Character with a cost of 4 or less from a 14-card trash. Over 7 cards, the trash opens as a grid: 8 per row, newest first, type filters and a count of eligible cards.",
  inputMode: "interactive",
  cardsUsed: [...new Set(["OP01-001", "OP01-060", ...BIG_TRASH_IDS])],
  initialState: baseState(BIG_TRASH),
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "SELECT_TARGET",
        cards: BIG_TRASH,
        validTargets: BIG_TRASH_VALID,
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
      action.selectedInstanceIds.every((id) => BIG_TRASH_VALID.includes(id)),
    hint: "Pick up to one eligible card from the grid",
  },
};

const DECK_SEARCH_IDS = [
  "OP01-025", "OP05-010", "P-028", "OP11-003", "OP01-010", "ST01-006", "OP02-060",
  "OP03-052", "OP01-036", "OP02-033", "OP09-025", "OP01-030", "OP09-060",
];
const DECK_SEARCH: CardInstance[] = DECK_SEARCH_IDS.map((cardId, i) =>
  makeCard({ instanceId: `p0-search-${i}`, cardId, zone: "DECK", controller: 0 }),
);

export const deckSearchGridScenario: Scenario = {
  id: "deck-search-grid",
  title: "Search the whole deck (grid)",
  category: "prompts",
  description:
    "Search your deck for up to 1 card and add it to your hand. The deck grid is sorted by card type, then cost, never in deck order; the rest rejoin the deck, so there is no order step.",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", ...DECK_SEARCH_IDS],
  initialState: baseState(),
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "ARRANGE_TOP_CARDS",
        cards: DECK_SEARCH,
        sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
        actionLabel: "Search Deck",
        effectDescription:
          "Search your deck for up to 1 card and add it to your hand. Then, shuffle your deck.",
        canSendToBottom: true,
        restDestination: "BOTTOM",
        validTargets: DECK_SEARCH.map((card) => card.instanceId),
        maxKeep: 1,
        restOrderMatters: false,
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["ARRANGE_TOP_CARDS"],
    predicate: (action) => action.type === "ARRANGE_TOP_CARDS",
    hint: "Pick up to one card from the deck grid",
  },
};

// OPT-1100: picks across two zones (Prompt Spec §6.3). The sandbox card
// bundle does not hold Koala (EB03-042) or OP18-117, so these scenarios
// play their prompts with bundle cards.

// Modelled on Koala (EB03-042) [On K.O.]: up to 1 Character from the hand
// or the trash.
// The ineligible card sits in the middle so the pick visibly moves the
// pickable cards to the front of the hand.
const KOALA_HAND: CardInstance[] = ["OP05-010", "OP01-030", "OP02-060"].map(
  (cardId, i) => makeCard({ instanceId: `p0-koala-hand-${i}`, cardId, zone: "HAND", controller: 0 }),
);
const KOALA_TRASH: CardInstance[] = ["OP02-087", "OP01-036", "OP09-060", "OP02-033", "OP11-003"].map(
  (cardId, i) => makeCard({ instanceId: `p0-koala-trash-${i}`, cardId, zone: "TRASH", controller: 0 }),
);
const KOALA_VALID = [
  KOALA_HAND[0].instanceId,
  KOALA_HAND[2].instanceId,
  KOALA_TRASH[1].instanceId,
  KOALA_TRASH[3].instanceId,
];

export const handOrTrashPickScenario: Scenario = {
  id: "hand-or-trash-pick",
  title: "Pick from your hand or trash",
  category: "prompts",
  description:
    "Modelled on Koala (EB03-042) [On K.O.]: play up to 1 Character with a cost of 6 or less from your hand or trash. Pickable hand cards move to the front and the rest dim, the trash opens in the fan, and a pick in either zone replaces a pick in the other.",
  inputMode: "interactive",
  cardsUsed: [
    ...new Set([
      "OP01-001",
      "OP01-060",
      ...KOALA_HAND.map((card) => card.cardId),
      ...KOALA_TRASH.map((card) => card.cardId),
    ]),
  ],
  initialState: baseState(KOALA_TRASH, { hand: KOALA_HAND }),
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "SELECT_TARGET",
        cards: [...KOALA_HAND, ...KOALA_TRASH],
        validTargets: KOALA_VALID,
        sourceCard: { cardId: "OP02-087", instanceId: KOALA_TRASH[0].instanceId },
        effectDescription:
          "[On K.O.] Play up to 1 Character card with a cost of 6 or less from your hand or trash.",
        instruction: "Play up to 1 Character with a cost of 6 or less.",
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
      action.selectedInstanceIds.length <= 1 &&
      action.selectedInstanceIds.every((id) => KOALA_VALID.includes(id)),
    hint: "Pick up to one eligible card from your hand or the trash",
  },
};

// Modelled on OP18-117: up to a total of 5 Characters with different
// names, from the deck or the trash. Jinbe sits in both zones.
const VICE_DECK_IDS = [
  "OP01-025", "OP02-033", "OP01-036", "OP02-060", "OP01-010", "ST01-006",
  "OP05-010", "OP01-030", "OP09-060", "OP03-052",
];
const VICE_DECK: CardInstance[] = VICE_DECK_IDS.map((cardId, i) =>
  makeCard({ instanceId: `p0-vice-deck-${i}`, cardId, zone: "DECK", controller: 0 }),
);
const VICE_TRASH_IDS = ["OP02-033", "OP09-025", "OP11-003", "OP01-030"];
const VICE_TRASH: CardInstance[] = VICE_TRASH_IDS.map((cardId, i) =>
  makeCard({ instanceId: `p0-vice-trash-${i}`, cardId, zone: "TRASH", controller: 0 }),
);
const VICE_VALID = [
  ...VICE_DECK.slice(0, 7).map((card) => card.instanceId),
  VICE_TRASH[0].instanceId,
  VICE_TRASH[1].instanceId,
];

export const deckAndTrashPickScenario: Scenario = {
  id: "deck-and-trash-pick",
  title: "Pick from your deck and trash",
  category: "prompts",
  description:
    "Modelled on OP18-117: play up to a total of 5 Characters with different names from your deck or trash. One grid with a Deck tab and a Trash tab, each counting its picks; a card that shares a name with a pick dims and reads Same name (Jinbe is in both).",
  inputMode: "interactive",
  cardsUsed: [...new Set(["OP01-001", "OP01-060", ...VICE_DECK_IDS, ...VICE_TRASH_IDS])],
  initialState: baseState(VICE_TRASH),
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "SELECT_TARGET",
        cards: [...VICE_DECK, ...VICE_TRASH],
        validTargets: VICE_VALID,
        sourceCard: { cardId: "OP01-030", instanceId: "p0-event-two-zone" },
        effectDescription:
          "[Main] Play up to a total of 5 Character cards with different card names from your deck or trash. Then, shuffle your deck.",
        instruction: "Play up to 5 Characters with different names.",
        countMin: 0,
        countMax: 5,
        uniquenessConstraint: { field: "name" },
        ctaLabel: "Confirm",
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["SELECT_TARGET"],
    predicate: (action) =>
      action.type === "SELECT_TARGET" &&
      action.selectedInstanceIds.length <= 5 &&
      action.selectedInstanceIds.every((id) => VICE_VALID.includes(id)),
    hint: "Pick up to five Characters with different names across both tabs",
  },
};

// OPT-1098: a blind pick from the opponent's hand (rule 8-4-4-1). The server
// sends fresh opaque tokens in a shuffled order for each prompt (OPT-838), so
// the prompt's cards carry no card id and no hand position.
const BLIND_OPP_HAND: CardInstance[] = Array.from({ length: 9 }, (_, i) =>
  makeCard({ instanceId: `p1-hand-${i}`, cardId: "hidden", zone: "HAND", controller: 1 }),
);
const BLIND_TOKENS: CardInstance[] = [4, 7, 1, 9, 2, 6, 3, 8, 5].map((n) =>
  makeCard({ instanceId: `blind-7f3a-${n}`, cardId: "hidden", zone: "HAND", controller: 1 }),
);

export const blindHandPickScenario: Scenario = {
  id: "blind-hand-pick",
  title: "Pick face-down from the opponent's hand",
  category: "prompts",
  description:
    "Modelled on X.Drake (OP17-075) [On Play]: trash 1 card from your opponent's hand. X.Drake is not in the sandbox card set, so the sandbox Leader stands in as the prompt's source card. The 9 cards open face down in two rows of the fan, in an order the server shuffled. An exact pick is mandatory: Confirm only, no Skip.",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", "OP01-010", "OP11-003", "ST01-006"],
  initialState: baseState([], { oppHand: BLIND_OPP_HAND }),
  script: [
    {
      type: "prompt",
      prompt: {
        promptType: "SELECT_TARGET",
        cards: BLIND_TOKENS,
        validTargets: BLIND_TOKENS.map((card) => card.instanceId),
        blindSelection: true,
        sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
        // Stand-in source: the effect text below is X.Drake's, not this card's.
        effectDescription: "[On Play] DON!! −2: Trash 1 card from your opponent's hand.",
        instruction: "Trash 1 card from your opponent's hand.",
        countMin: 1,
        countMax: 1,
        ctaLabel: "Confirm",
      },
    },
  ],
  expectedResponse: {
    allowedActionTypes: ["SELECT_TARGET"],
    predicate: (action) =>
      action.type === "SELECT_TARGET" &&
      action.selectedInstanceIds.length === 1 &&
      action.selectedInstanceIds.every((id) => id.startsWith("blind-7f3a-")),
    hint: "Pick one face-down card",
  },
};
