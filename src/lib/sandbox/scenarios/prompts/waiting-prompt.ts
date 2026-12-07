// Scenarios: the waiting player's read-only modal while the
// opponent answers a prompt (Prompt Spec §10, OPT-1092). The worker sends the
// waiting view (`waitingPrompt`); these scenarios supply it directly.

import type { TurnState } from "@shared/game-types";
import {
  makeCard,
  makeDonStack,
  makeLifeStack,
  playerSlot,
} from "../helpers";
import type { Scenario } from "../types";

const TURN: TurnState = {
  number: 3,
  activePlayerIndex: 1,
  phase: "MAIN",
  battleSubPhase: null,
  battle: null,
  oncePerTurnUsed: {},
  actionsPerformedThisTurn: [],
  deckHitZeroThisTurn: [false, false],
};

const OPP_CHARACTER = makeCard({
  instanceId: "p1-char-1",
  cardId: "OP05-010",
  zone: "CHARACTER",
  controller: 1,
  turnPlayed: 3,
});

const BASE = {
  category: "prompts",
  inputMode: "interactive",
  cardsUsed: ["OP01-001", "OP01-060", "OP05-010"],
  promptRespondingPlayer: 1,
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
        life: makeLifeStack({ count: 4, cardId: "OP01-001", prefix: "p0-life" }),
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
        characters: [OPP_CHARACTER, null, null, null, null],
        life: makeLifeStack({ count: 5, cardId: "OP01-060", prefix: "p1-life" }),
        donCostArea: makeDonStack({ count: 4, prefix: "p1-don" }),
        donDeck: makeDonStack({ count: 6, prefix: "p1-don-deck" }),
      }),
    ],
  },
  // The waiting player has nothing to answer: no action advances the runner.
  // The scenario is interactive only so the board's prompt overlays render.
  script: [{ type: "wait", ms: 3000 }],
  expectedResponse: {
    allowedActionTypes: [],
    predicate: () => false,
    hint: "Your opponent is choosing. Only Look at board is available",
  },
} satisfies Omit<Scenario, "id" | "title" | "description" | "waitingPrompt">;

export const waitingOpponentEffectScenario: Scenario = {
  ...BASE,
  id: "waiting-opponent-effect",
  title: "Waiting: opponent's effect",
  description:
    "The opponent resolves their Character's On Play. The waiting player sees \"Opponent is choosing\", the source card with its effect text on hover, a red origin label and a red top border, and no buttons except Look at board.",
  waitingPrompt: {
    respondingPlayer: 1,
    kind: "EFFECT",
    source: {
      cardId: "OP05-010",
      instanceId: "p1-char-1",
      originLabel: "Character effect",
      controller: 1,
    },
    effectText:
      "[On Play] K.O. up to 1 of your opponent's Characters with 1000 power or less.",
  },
};

export const waitingLifeTriggerScenario: Scenario = {
  ...BASE,
  id: "waiting-life-trigger",
  title: "Waiting: opponent's Life Trigger",
  description:
    "The opponent decides whether to activate a Life card's Trigger. The waiting player sees a plain \"Opponent is deciding\": no card and no Trigger label (rule 10-1-5-2).",
  waitingPrompt: { respondingPlayer: 1, kind: "LIFE_TRIGGER" },
};
