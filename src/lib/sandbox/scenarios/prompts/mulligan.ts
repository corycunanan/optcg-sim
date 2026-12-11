// Scenarios: the opening-hand mulligan in the board-center fan (2026-12-11
// redesign). The sandbox has no engine pregame, so `mulligan` on the
// scenario tells the runner to play the pregame around the prompt: who
// decides first, and the hand a Mulligan draws.

import type {
  CardInstance,
  PromptOptions,
  TurnState,
} from "@shared/game-types";
import { makeCard, makeDonStack, playerSlot } from "../helpers";
import type { Scenario } from "../types";

const TURN: TurnState = {
  number: 0,
  activePlayerIndex: 0,
  phase: "REFRESH",
  battleSubPhase: null,
  battle: null,
  oncePerTurnUsed: {},
  actionsPerformedThisTurn: [],
  deckHitZeroThisTurn: [false, false],
};

const OPENING_IDS = ["OP01-010", "ST01-006", "OP01-025", "OP11-003", "P-028"];
const NEW_IDS = ["OP05-010", "OP01-030", "OP13-028", "OP02-033", "OP09-025"];

function hand(prefix: string, ids: readonly string[]): CardInstance[] {
  return ids.map((cardId, i) =>
    makeCard({ instanceId: `${prefix}-${i}`, cardId, zone: "HAND", controller: 0 })
  );
}

const ME_DECK: CardInstance[] = Array.from({ length: 45 }, (_, i) =>
  makeCard({ instanceId: `p0-deck-${i}`, cardId: "OP01-010", zone: "DECK", controller: 0 })
);
const OPP_HAND: CardInstance[] = Array.from({ length: 5 }, (_, i) =>
  makeCard({ instanceId: `p1-hand-${i}`, cardId: "hidden", zone: "HAND", controller: 1 })
);
const OPP_DECK: CardInstance[] = Array.from({ length: 45 }, (_, i) =>
  makeCard({ instanceId: `p1-deck-${i}`, cardId: "hidden", zone: "DECK", controller: 1 })
);

export const MULLIGAN_PROMPT: PromptOptions = {
  promptType: "PLAYER_CHOICE",
  choices: [
    { id: "KEEP", label: "Keep" },
    { id: "REDRAW", label: "Redraw" },
  ],
  effectDescription: "PREGAME_MULLIGAN",
  source: "PREGAME",
};

const STATE = {
  myIndex: 0 as const,
  turn: TURN,
  players: [
    playerSlot({
      playerId: "p0",
      leader: makeCard({ instanceId: "p0-leader", cardId: "OP01-001", zone: "LEADER", controller: 0 }),
      hand: hand("p0-hand", OPENING_IDS),
      deck: ME_DECK,
      donDeck: makeDonStack({ count: 10, prefix: "p0-don-deck" }),
    }),
    playerSlot({
      playerId: "p1",
      leader: makeCard({ instanceId: "p1-leader", cardId: "OP01-060", zone: "LEADER", controller: 1 }),
      hand: OPP_HAND,
      deck: OPP_DECK,
      donDeck: makeDonStack({ count: 10, prefix: "p1-don-deck" }),
    }),
  ] as [ReturnType<typeof playerSlot>, ReturnType<typeof playerSlot>],
};

const BASE = {
  category: "prompts",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", ...OPENING_IDS, ...NEW_IDS],
  initialState: STATE,
  expectedResponse: {
    allowedActionTypes: ["PLAYER_CHOICE"],
    predicate: (action) =>
      action.type === "PLAYER_CHOICE" &&
      (action.choiceId === "KEEP" || action.choiceId === "REDRAW"),
    hint: "Confirm keeps the hand; Mulligan draws 5 new cards",
  },
} satisfies Omit<Scenario, "id" | "title" | "description" | "script" | "mulligan">;

export const mulliganFirstScenario: Scenario = {
  ...BASE,
  id: "mulligan-first",
  title: "Mulligan: you decide first",
  description:
    "Your opening hand flies off the deck into the center fan. Confirm keeps it (the cards fly into your hand); Mulligan sends them back into the deck, shuffles, and deals 5 new cards that go to your hand on their own.",
  mulligan: { viewerFirst: true, redrawHand: hand("p0-hand-new", NEW_IDS) },
  script: [{ type: "prompt", prompt: MULLIGAN_PROMPT }],
};

export const mulliganSecondScenario: Scenario = {
  ...BASE,
  id: "mulligan-second",
  title: "Mulligan: opponent decides first",
  description:
    "Going second: the waiting modal shows while your opponent decides and your hand stays in the deck. Then your hand flies into the fan.",
  mulligan: { viewerFirst: false, redrawHand: hand("p0-hand-new", NEW_IDS) },
  script: [
    { type: "wait", ms: 2500 },
    { type: "prompt", prompt: MULLIGAN_PROMPT },
  ],
};
