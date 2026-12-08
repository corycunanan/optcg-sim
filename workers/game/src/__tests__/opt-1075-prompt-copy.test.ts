/**
 * OPT-1075 — the origin label, headline and helper line the worker writes for
 * every prompt (PROMPT-SPEC.md §5, wording from the copy tables in "Effect
 * modal copy: every prompt").
 *
 * The golden test at the end renders one segment per prompt family and per
 * copy rule, so a change to the generator shows up as a copy diff.
 */

import { describe, expect, it } from "vitest";
import type {
  CardData,
  CardInstance,
  GameState,
  PendingPromptState,
} from "../types.js";
import type { EffectStackFrame } from "../types.js";
import type { Action } from "../engine/effect-types.js";
import { withPromptCopy } from "../engine/prompt-copy.js";
import { generateHeadline } from "../engine/effect-resolver/target-instruction.js";
import { CARDS, createBattleReadyState, createTestCardDb } from "./factories.js";

function base(): { state: GameState; cardDb: Map<string, CardData> } {
  const cardDb = createTestCardDb();
  return { state: createBattleReadyState(cardDb), cardDb };
}

function character(state: GameState, player: 0 | 1, suffix: string): CardInstance {
  const card = state.players[player].characters.find(
    (candidate): candidate is CardInstance =>
      candidate !== null && candidate.instanceId === `char-${player}-${suffix}`,
  );
  if (!card) throw new Error(`missing char-${player}-${suffix}`);
  return card;
}

/** A frame that raised the prompt, paused on `action`. */
function frame(
  sourceInstanceId: string,
  action: Action | null,
  options: { payingCosts?: boolean } = {},
): EffectStackFrame {
  return {
    id: "frame-1",
    sourceCardInstanceId: sourceInstanceId,
    controller: 0,
    phase: "RESOLVING",
    effectBlock: { id: "block-1", category: "activate", actions: action ? [action] : [] },
    pausedAction: action,
    remainingActions: [],
    resultRefs: {},
    costs: options.payingCosts ? [{ type: "DON_MINUS", params: { amount: 1 } }] : [],
    costsPaid: !options.payingCosts,
  } as unknown as EffectStackFrame;
}

function selectTarget(
  cards: CardInstance[],
  countMin: number,
  countMax: number,
  extra: Partial<Extract<PendingPromptState["options"], { promptType: "SELECT_TARGET" }>> = {},
): PendingPromptState {
  return {
    options: {
      promptType: "SELECT_TARGET",
      cards,
      validTargets: cards.map((card) => card.instanceId),
      effectDescription: "Select a card",
      countMin,
      countMax,
      ctaLabel: "Confirm",
      ...extra,
    },
    respondingPlayer: 0,
    resumeContext: "frame-1",
  };
}

function handCard(cardId: string, player: 0 | 1, suffix: string): CardInstance {
  return {
    instanceId: `hand-${player}-${suffix}`,
    cardId,
    zone: "HAND",
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: player,
    owner: player,
  };
}

function zoneCard(
  cardId: string,
  player: 0 | 1,
  suffix: string,
  zone: CardInstance["zone"],
): CardInstance {
  return { ...handCard(cardId, player, suffix), zone };
}

function copyOf(
  state: GameState,
  prompt: PendingPromptState,
  cardDb: Map<string, CardData>,
  stackFrame?: EffectStackFrame,
) {
  const withFrame: GameState = stackFrame
    ? { ...state, effectStack: [stackFrame] }
    : state;
  const options = withPromptCopy(withFrame, prompt, cardDb).options;
  return {
    originLabel: options.originLabel,
    headline: options.headline,
    helperLine: options.helperLine,
  };
}

describe("OPT-1075 prompt copy — origin label", () => {
  const sources: Array<{ name: string; cardId: string; label: string }> = [
    { name: "a Leader", cardId: CARDS.LEADER.id, label: "Leader effect" },
    { name: "a Character", cardId: CARDS.VANILLA.id, label: "Character effect" },
    { name: "a Stage", cardId: CARDS.STAGE.id, label: "Stage effect" },
    { name: "an Event", cardId: CARDS.EVENT_COUNTER.id, label: "Event effect" },
  ];

  for (const source of sources) {
    it(`reads "${source.label}" for ${source.name}`, () => {
      const { state, cardDb } = base();
      const sourceInstance: CardInstance = {
        ...character(state, 0, "v1"),
        instanceId: "source-1",
        cardId: source.cardId,
        zone: "TRASH",
      };
      const players = [...state.players] as GameState["players"];
      players[0] = { ...players[0], trash: [sourceInstance, ...players[0].trash] };

      const copy = copyOf(
        { ...state, players },
        selectTarget([character(state, 1, "v1")], 1, 1),
        cardDb,
        frame("source-1", { type: "KO", target: { type: "CHARACTER", controller: "OPPONENT" } } as Action),
      );
      expect(copy.originLabel).toBe(source.label);
    });
  }

  it('adds "· Cost" while a cost is being paid', () => {
    const { state, cardDb } = base();
    const copy = copyOf(
      state,
      selectTarget([handCard(CARDS.VANILLA.id, 0, "a")], 1, 1),
      cardDb,
      frame(
        state.players[0].leader.instanceId,
        { type: "TRASH_FROM_HAND", params: { amount: 1 } } as Action,
        { payingCosts: true },
      ),
    );
    expect(copy.originLabel).toBe("Leader effect · Cost");
  });

  it('reads "Battle" for the Block Step and "Trigger effect" for a Life Trigger', () => {
    const { state, cardDb } = base();
    const blocker = copyOf(
      state,
      {
        options: {
          promptType: "SELECT_BLOCKER",
          validTargets: [character(state, 1, "b1").instanceId],
          optional: true,
          timeoutMs: 30000,
        },
        respondingPlayer: 1,
        resumeContext: null,
      },
      cardDb,
    );
    expect(blocker).toEqual({
      originLabel: "Battle",
      headline: "Block with a [Blocker] Character?",
      helperLine: undefined,
    });

    const trigger = copyOf(
      state,
      {
        options: {
          promptType: "REVEAL_TRIGGER",
          cards: [zoneCard(CARDS.TRIGGER.id, 1, "life", "LIFE")],
          effectDescription: "[Trigger] Play this card.",
          optional: false,
          timeoutMs: 30000,
        },
        respondingPlayer: 1,
        resumeContext: null,
      },
      cardDb,
    );
    expect(trigger.originLabel).toBe("Trigger effect");
    expect(trigger.headline).toBe("Activate this Life card's Trigger?");
    expect(trigger.helperLine).toBeUndefined();
  });
});

describe("OPT-1075 prompt copy — headline", () => {
  it('writes "K.O." and never "KO", and no trailing period', () => {
    const headline = generateHeadline(
      { type: "KO", target: { type: "CHARACTER", controller: "OPPONENT" } } as Action,
      { type: "CHARACTER", controller: "OPPONENT", filter: { cost_max: 4, is_rested: true } },
      1,
      1,
    );
    expect(headline).toBe("K.O. a Character with a cost of 4 or less that is rested");
    expect(headline).not.toContain("KO ");
    expect(headline?.endsWith(".")).toBe(false);
  });

  const counts: Array<{ name: string; min: number; max: number; expected: string }> = [
    { name: 'exactly 1 reads "a"', min: 1, max: 1, expected: "Rest a Character" },
    { name: 'up to 1 reads "a"', min: 0, max: 1, expected: "Rest a Character" },
    { name: "exactly 2 reads the number", min: 2, max: 2, expected: "Rest 2 Characters" },
    { name: 'from 0 reads "up to 2"', min: 0, max: 2, expected: "Rest up to 2 Characters" },
    { name: "a range reads both bounds", min: 1, max: 3, expected: "Rest 1 to 3 Characters" },
  ];

  for (const testCase of counts) {
    it(testCase.name, () => {
      expect(
        generateHeadline(
          { type: "SET_REST", target: { type: "CHARACTER" } } as Action,
          { type: "CHARACTER" },
          testCase.min,
          testCase.max,
        ),
      ).toBe(testCase.expected);
    });
  }

  it("leaves the owner to the helper line", () => {
    expect(
      generateHeadline(
        { type: "KO", target: { type: "CHARACTER", controller: "OPPONENT" } } as Action,
        { type: "CHARACTER", controller: "OPPONENT" },
        1,
        1,
      ),
    ).toBe("K.O. a Character");
  });

  it("keeps the card's own filter words", () => {
    expect(
      generateHeadline(
        { type: "PLAY_CARD", target: { type: "CHARACTER_CARD" } } as Action,
        {
          type: "CHARACTER_CARD",
          filter: { traits: ["Straw Hat Crew"], cost_max: 4 },
        },
        1,
        1,
      ),
    ).toBe("Play a Character with a cost of 4 or less with the {Straw Hat Crew} type");
  });

  it("names the zone of an off-field pick", () => {
    expect(
      generateHeadline(
        { type: "TRASH_FROM_HAND", target: { type: "CARD_IN_HAND" } } as Action,
        { type: "CARD_IN_HAND", controller: "SELF" },
        2,
        2,
      ),
    ).toBe("Trash 2 cards from your hand");
  });

  it("stays under 60 characters for a plain pick", () => {
    const { state, cardDb } = base();
    const copy = copyOf(
      state,
      selectTarget([character(state, 1, "v1")], 1, 1),
      cardDb,
      frame(
        state.players[0].leader.instanceId,
        { type: "KO", target: { type: "CHARACTER", controller: "OPPONENT" } } as Action,
      ),
    );
    expect(copy.headline).toBe("K.O. a Character");
    expect((copy.headline ?? "").length).toBeLessThan(60);
  });

  it("falls back to the prompt's own instruction when the grammar cannot render the target", () => {
    const { state, cardDb } = base();
    const copy = copyOf(
      state,
      selectTarget([character(state, 1, "v1")], 1, 1, {
        instruction: "Choose 1 of your opponent's cards in hand.",
      }),
      cardDb,
      frame(state.players[0].leader.instanceId, null),
    );
    expect(copy.headline).toBe("Choose 1 of your opponent's cards in hand");
  });

  it("falls back to the instruction for an action with no headline verb", () => {
    expect(
      generateHeadline(
        { type: "SET_BASE_POWER", params: { amount: 5000 } } as never,
        { type: "CHARACTER", controller: "OPPONENT", count: { exact: 1 } } as never,
        1,
        1,
      ),
    ).toBeUndefined();
  });

  it("words the choice, cost-choice and DON!! prompts", () => {
    const { state, cardDb } = base();

    const effectOrder = copyOf(
      state,
      {
        options: {
          promptType: "PLAYER_CHOICE",
          actionLabel: "Choose an Effect",
          choices: [
            { id: "a", label: "Rest" },
            { id: "b", label: "Set Active" },
          ],
          effectDescription: "Choose an effect",
        },
        respondingPlayer: 0,
        resumeContext: null,
      },
      cardDb,
    );
    expect(effectOrder.headline).toBe("Choose which effect to activate first");
    expect(effectOrder.helperLine).toBeUndefined();

    const costChoice = copyOf(
      state,
      {
        options: {
          promptType: "PLAYER_CHOICE",
          actionLabel: "Pay Cost",
          choices: [
            { id: "a", label: "Trash 1 card" },
            { id: "b", label: "DON!! −1" },
          ],
          effectDescription: "Choose a cost",
        },
        respondingPlayer: 0,
        resumeContext: null,
      },
      cardDb,
    );
    expect(costChoice.headline).toBe("Choose a cost to pay");

    const don = copyOf(
      state,
      {
        options: {
          promptType: "REDISTRIBUTE_DON",
          validSourceCardIds: [],
          validTargetCardIds: [],
          maxTransfers: 2,
          effectDescription: "Move DON!!",
        },
        respondingPlayer: 0,
        resumeContext: null,
      },
      cardDb,
    );
    expect(don.headline).toBe("Move up to 2 DON!! between your Leader and Characters");
  });

  it('words a plain optional effect as "Activate this effect?"', () => {
    const { state, cardDb } = base();
    const copy = copyOf(
      state,
      {
        options: {
          promptType: "OPTIONAL_EFFECT",
          effectDescription: "Draw 1 card",
        },
        respondingPlayer: 0,
        resumeContext: null,
      },
      cardDb,
    );
    expect(copy.headline).toBe("Activate this effect?");
    expect(copy.helperLine).toBeUndefined();
  });
});

describe("OPT-1075 prompt copy — helper line", () => {
  const zones: Array<{ name: string; cards: () => CardInstance[]; expected: string }> = [
    {
      name: "own hand",
      cards: () => [handCard(CARDS.VANILLA.id, 0, "a"), handCard(CARDS.RUSH.id, 0, "b")],
      expected: "Select 1 from your hand",
    },
    {
      name: "opponent's hand",
      cards: () => [handCard(CARDS.VANILLA.id, 1, "a")],
      expected: "Select 1 from your opponent's hand",
    },
    {
      name: "own trash",
      cards: () => [zoneCard(CARDS.VANILLA.id, 0, "a", "TRASH")],
      expected: "Select 1 from your trash",
    },
    {
      name: "own Life",
      cards: () => [zoneCard(CARDS.VANILLA.id, 0, "a", "LIFE")],
      expected: "Select 1 from your Life",
    },
    {
      name: "the top of the deck",
      cards: () => [
        zoneCard(CARDS.VANILLA.id, 0, "a", "DECK"),
        zoneCard(CARDS.RUSH.id, 0, "b", "DECK"),
        zoneCard(CARDS.BLOCKER.id, 0, "c", "DECK"),
      ],
      expected: "Select 1 from the top 3 of your deck",
    },
    {
      name: "own DON!! cards",
      cards: () => [zoneCard(CARDS.VANILLA.id, 0, "a", "COST_AREA")],
      expected: "Select 1 from your DON!! cards",
    },
  ];

  for (const testCase of zones) {
    it(`names ${testCase.name}`, () => {
      const { state, cardDb } = base();
      const copy = copyOf(state, selectTarget(testCase.cards(), 1, 1), cardDb);
      expect(copy.helperLine).toBe(testCase.expected);
    });
  }

  it("names the field zones from the responder's seat", () => {
    const { state, cardDb } = base();
    expect(
      copyOf(state, selectTarget([character(state, 1, "v1")], 0, 1), cardDb).helperLine,
    ).toBe("Select up to 1 from your opponent's Characters");
    expect(
      copyOf(state, selectTarget([character(state, 0, "v1")], 1, 1), cardDb).helperLine,
    ).toBe("Select 1 from your Characters");
    expect(
      copyOf(
        state,
        selectTarget([character(state, 0, "v1"), character(state, 1, "v1")], 1, 1),
        cardDb,
      ).helperLine,
    ).toBe("Select 1 from the Characters on the field");
    expect(
      copyOf(
        state,
        selectTarget([state.players[0].leader, character(state, 0, "v1")], 1, 1),
        cardDb,
      ).helperLine,
    ).toBe("Select 1 from your Leader or Characters");
  });

  it("joins two zones with \"or\" and one \"your\"", () => {
    const { state, cardDb } = base();
    const copy = copyOf(
      state,
      selectTarget(
        [handCard(CARDS.VANILLA.id, 0, "a"), zoneCard(CARDS.STAGE.id, 0, "s", "STAGE")],
        1,
        1,
      ),
      cardDb,
    );
    expect(copy.helperLine).toBe("Select 1 from your hand or Stage");
  });

  it("writes the count as 1, 2, up to 2 or a range", () => {
    const { state, cardDb } = base();
    const hand = [
      handCard(CARDS.VANILLA.id, 0, "a"),
      handCard(CARDS.RUSH.id, 0, "b"),
      handCard(CARDS.BLOCKER.id, 0, "c"),
    ];
    const line = (min: number, max: number) =>
      copyOf(state, selectTarget(hand, min, max), cardDb).helperLine;

    expect(line(1, 1)).toBe("Select 1 from your hand");
    expect(line(2, 2)).toBe("Select 2 from your hand");
    expect(line(0, 2)).toBe("Select up to 2 from your hand");
    expect(line(1, 3)).toBe("Select 1 to 3 from your hand");
  });

  it("gives no helper line to a prompt with nothing to pick from", () => {
    const { state, cardDb } = base();
    expect(copyOf(state, selectTarget([], 1, 1), cardDb).helperLine).toBeUndefined();
  });
});

describe("OPT-1075 prompt copy — golden", () => {
  it("renders one segment per prompt family", () => {
    const { state, cardDb } = base();
    const leader = state.players[0].leader.instanceId;
    const koFrame = frame(leader, {
      type: "KO",
      target: { type: "CHARACTER", controller: "OPPONENT" },
    } as Action);
    const costFrame = frame(
      leader,
      { type: "TRASH_FROM_HAND", params: { amount: 1 } } as Action,
      { payingCosts: true },
    );

    const golden = {
      "K.O. a Character": copyOf(
        state,
        selectTarget([character(state, 1, "v1")], 1, 1),
        cardDb,
        koFrame,
      ),
      "cost: trash from hand": copyOf(
        state,
        selectTarget([handCard(CARDS.VANILLA.id, 0, "a")], 1, 1),
        cardDb,
        costFrame,
      ),
      "deck search": copyOf(
        state,
        selectTarget(
          [
            zoneCard(CARDS.VANILLA.id, 0, "a", "DECK"),
            zoneCard(CARDS.RUSH.id, 0, "b", "DECK"),
          ],
          0,
          1,
          { instruction: "Add 1 card to your hand." },
        ),
        cardDb,
      ),
      "block step": copyOf(
        state,
        {
          options: {
            promptType: "SELECT_BLOCKER",
            validTargets: [],
            optional: true,
            timeoutMs: 30000,
          },
          respondingPlayer: 1,
          resumeContext: null,
        },
        cardDb,
      ),
      "life trigger": copyOf(
        state,
        {
          options: {
            promptType: "REVEAL_TRIGGER",
            cards: [zoneCard(CARDS.TRIGGER.id, 0, "life", "LIFE")],
            effectDescription: "[Trigger] Play this card.",
            optional: false,
            timeoutMs: 30000,
          },
          respondingPlayer: 0,
          resumeContext: null,
        },
        cardDb,
      ),
      "optional effect": copyOf(
        state,
        {
          options: { promptType: "OPTIONAL_EFFECT", effectDescription: "Draw 1 card" },
          respondingPlayer: 0,
          resumeContext: null,
        },
        cardDb,
      ),
      "effect order": copyOf(
        state,
        {
          options: {
            promptType: "PLAYER_CHOICE",
            actionLabel: "Choose an Effect",
            choices: [{ id: "a", label: "Rest" }],
            effectDescription: "Choose an effect",
          },
          respondingPlayer: 0,
          resumeContext: null,
        },
        cardDb,
      ),
      "don redistribution": copyOf(
        state,
        {
          options: {
            promptType: "REDISTRIBUTE_DON",
            validSourceCardIds: [],
            validTargetCardIds: [],
            maxTransfers: 1,
            effectDescription: "Move DON!!",
          },
          respondingPlayer: 0,
          resumeContext: null,
        },
        cardDb,
      ),
    };

    expect(golden).toMatchInlineSnapshot(`
      {
        "K.O. a Character": {
          "headline": "K.O. a Character",
          "helperLine": "Select 1 from your opponent's Characters",
          "originLabel": "Leader effect",
        },
        "block step": {
          "headline": "Block with a [Blocker] Character?",
          "helperLine": undefined,
          "originLabel": "Battle",
        },
        "cost: trash from hand": {
          "headline": "Trash a card from your hand",
          "helperLine": "Select 1 from your hand",
          "originLabel": "Leader effect · Cost",
        },
        "deck search": {
          "headline": "Add 1 card to your hand",
          "helperLine": "Select up to 1 from the top 2 of your deck",
          "originLabel": undefined,
        },
        "don redistribution": {
          "headline": "Move up to 1 DON!! between your Leader and Characters",
          "helperLine": undefined,
          "originLabel": undefined,
        },
        "effect order": {
          "headline": "Choose which effect to activate first",
          "helperLine": undefined,
          "originLabel": undefined,
        },
        "life trigger": {
          "headline": "Activate this Life card's Trigger?",
          "helperLine": undefined,
          "originLabel": "Trigger effect",
        },
        "optional effect": {
          "headline": "Activate this effect?",
          "helperLine": undefined,
          "originLabel": undefined,
        },
      }
    `);
  });
});
