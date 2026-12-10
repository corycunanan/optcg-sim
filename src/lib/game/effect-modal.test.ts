import { describe, expect, it } from "vitest";
import type {
  CardDb,
  CardInstance,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import {
  distinctPickHeadline,
  aggregateTotalText,
  effectModalHeadline,
  generatedPickHeadline,
  effectModalOrigin,
  effectModalSource,
  isOpponentCard,
  pickCountText,
  pickHelperLine,
  usesEffectModal,
} from "./effect-modal";

const cardDb = {
  "OP01-001": { id: "OP01-001", name: "Zoro", type: "Leader" },
  "OP01-016": { id: "OP01-016", name: "Nami", type: "Character" },
  "OP01-086": { id: "OP01-086", name: "Overheat", type: "Event" },
} as unknown as CardDb;

const instance = (instanceId: string, cardId: string, controller: 0 | 1) =>
  ({ instanceId, cardId, controller, owner: controller }) as CardInstance;

const player = (cards: Partial<PlayerState>): PlayerState =>
  ({
    leader: null,
    characters: [],
    stage: null,
    hand: [],
    trash: [],
    life: [],
    removedFromGame: [],
    ...cards,
  }) as unknown as PlayerState;

const optional = (extra: Partial<PromptOptions> = {}): PromptOptions =>
  ({
    promptType: "OPTIONAL_EFFECT",
    effectDescription: "[On Play] You may draw 1 card.",
    ...extra,
  }) as PromptOptions;

describe("usesEffectModal", () => {
  it("routes only the prompt types that have moved into the modal", () => {
    expect(usesEffectModal(optional())).toBe(true);
    expect(
      usesEffectModal({
        promptType: "PLAYER_CHOICE",
        effectDescription: "",
        choices: [],
      })
    ).toBe(false);
    expect(usesEffectModal(null)).toBe(false);
  });
});

describe("effectModalSource", () => {
  it("prefers the worker's source card", () => {
    expect(
      effectModalSource(
        optional({
          sourceCard: { cardId: "OP01-016", instanceId: "i-nami" },
          cards: [instance("i-zoro", "OP01-001", 0)],
        } as Partial<PromptOptions>)
      )
    ).toEqual({ cardId: "OP01-016", instanceId: "i-nami" });
  });

  it("falls back to the optional effect's card", () => {
    expect(
      effectModalSource(
        optional({
          cards: [instance("i-zoro", "OP01-001", 0)],
        } as Partial<PromptOptions>)
      )
    ).toEqual({ cardId: "OP01-001", instanceId: "i-zoro" });
  });

  it("is null without either", () => {
    expect(effectModalSource(optional())).toBeNull();
  });
});

describe("effectModalOrigin", () => {
  const withSource = (cardId: string) =>
    optional({
      sourceCard: { cardId, instanceId: "x" },
    } as Partial<PromptOptions>);

  it("names the source card's type", () => {
    expect(
      effectModalOrigin({
        prompt: withSource("OP01-001"),
        cardDb,
        opponentSource: false,
      })
    ).toEqual({ label: "Leader effect", opponent: false, cost: false });
    expect(
      effectModalOrigin({
        prompt: withSource("OP01-016"),
        cardDb,
        opponentSource: false,
      }).label
    ).toBe("Character effect");
    expect(
      effectModalOrigin({
        prompt: withSource("OP01-086"),
        cardDb,
        opponentSource: false,
      }).label
    ).toBe("Event effect");
  });

  it("prefixes the opponent's cards and flags them", () => {
    expect(
      effectModalOrigin({
        prompt: withSource("OP01-001"),
        cardDb,
        opponentSource: true,
      })
    ).toEqual({
      label: "Opponent's Leader effect",
      opponent: true,
      cost: false,
    });
  });

  it("reads Trigger effect for a Life Trigger and Battle with no source", () => {
    expect(
      effectModalOrigin({
        prompt: {
          promptType: "REVEAL_TRIGGER",
          effectDescription: "",
          cards: [],
          optional: true,
          timeoutMs: 0,
          sourceCard: { cardId: "OP01-016", instanceId: "x" },
        },
        cardDb,
        opponentSource: false,
      }).label
    ).toBe("Trigger effect");
    expect(
      effectModalOrigin({ prompt: optional(), cardDb, opponentSource: false })
        .label
    ).toBe("Battle");
  });

  it("carries the cost flag", () => {
    expect(
      effectModalOrigin({
        prompt: withSource("OP01-001"),
        cardDb,
        opponentSource: false,
        cost: true,
      }).cost
    ).toBe(true);
  });
});

describe("isOpponentCard", () => {
  const me = player({ leader: instance("mine", "OP01-001", 0) });
  const opp = player({ characters: [instance("theirs", "OP01-016", 1)] });

  it("finds the card on either side by controller", () => {
    expect(isOpponentCard("mine", 0, me, opp)).toBe(false);
    expect(isOpponentCard("theirs", 0, me, opp)).toBe(true);
  });

  it("reads unknown cards and spectators as the viewer's own", () => {
    expect(isOpponentCard("gone", 0, me, opp)).toBe(false);
    expect(isOpponentCard("theirs", null, me, opp)).toBe(false);
    expect(isOpponentCard(undefined, 0, me, opp)).toBe(false);
  });
});

describe("effectModalHeadline", () => {
  it("asks a single optional effect as a question", () => {
    expect(effectModalHeadline(optional())).toBe("Activate this effect?");
  });

  it("reads the worker's headline when the prompt carries one (OPT-1075)", () => {
    expect(
      effectModalHeadline(
        optional({ headline: "Use this effect?" } as Partial<PromptOptions>)
      )
    ).toBe("Use this effect?");
    expect(
      effectModalHeadline({
        promptType: "SELECT_TARGET",
        effectDescription: "",
        validTargets: [],
        countMin: 1,
        countMax: 1,
        ctaLabel: "Confirm",
        instruction: "K.O. up to 1 of your opponent's Characters.",
        headline: "K.O. a Character with a cost of 4 or less",
      } as unknown as PromptOptions)
    ).toBe("K.O. a Character with a cost of 4 or less");
  });
});

describe("copy-doc headlines (OPT-1125)", () => {
  const binary = (effectDescription: string, headline?: string) =>
    ({
      promptType: "PLAYER_CHOICE",
      effectDescription,
      choices: [
        { id: "top", label: "Top" },
        { id: "bottom", label: "Bottom" },
      ],
      ...(headline ? { headline } : {}),
    }) as unknown as PromptOptions;

  it("uses the worker's headline for an engine instruction choice", () => {
    expect(
      effectModalHeadline(
        binary(
          "Choose top or bottom of your Life cards to trash",
          "Trash your top or bottom Life card"
        )
      )
    ).toBe("Trash your top or bottom Life card");
  });

  it("keeps the button copy's line when the choice carries effect text", () => {
    expect(
      effectModalHeadline(
        binary(
          "[On Play] Place this card at the top or bottom of your deck.",
          "[On Play] Place this card at the top or bottom of your deck"
        )
      )
    ).toBe("Choose the top or bottom");
  });

  it("takes a generated keep-step headline, not the printed effect text", () => {
    expect(
      generatedPickHeadline({
        headline: "Add up to 1 {Straw Hat Crew} card to your hand",
        effectDescription: "[On Play] Look at 5 cards from the top of your deck.",
      })
    ).toBe("Add up to 1 {Straw Hat Crew} card to your hand");
    expect(
      generatedPickHeadline({
        headline: "[On Play] Look at 5 cards from the top of your deck",
        effectDescription: "[On Play] Look at 5 cards from the top of your deck.",
      })
    ).toBeUndefined();
    expect(generatedPickHeadline({ effectDescription: "x" })).toBeUndefined();
  });
});

describe("effectModalOrigin with the worker's label (OPT-1075)", () => {
  const sent = (originLabel: string) =>
    optional({
      sourceCard: { cardId: "OP01-001", instanceId: "x" },
      originLabel,
    } as Partial<PromptOptions>);

  it("uses the sent label over the card type and reads its cost suffix", () => {
    expect(
      effectModalOrigin({
        prompt: sent("Stage effect · Cost"),
        cardDb,
        opponentSource: false,
      })
    ).toEqual({ label: "Stage effect", opponent: false, cost: true });
  });

  it("still prefixes the opponent's cards", () => {
    expect(
      effectModalOrigin({
        prompt: sent("Trigger effect"),
        cardDb,
        opponentSource: true,
      }).label
    ).toBe("Opponent's Trigger effect");
  });
});

describe("on-board pick copy (OPT-1091)", () => {
  const me = player({
    leader: instance("my-leader", "OP01-001", 0),
    characters: [instance("my-char", "OP01-016", 0)],
    donCostArea: [{ instanceId: "my-don", state: "ACTIVE" }],
  } as unknown as Partial<PlayerState>);
  const opp = player({
    leader: instance("opp-leader", "OP01-001", 1),
    characters: [instance("opp-char", "OP01-016", 1), null],
    donCostArea: [],
  } as unknown as Partial<PlayerState>);
  const pick = (validTargets: string[], countMin = 0, countMax = 1) => ({
    validTargets,
    countMin,
    countMax,
  });

  it("names the count and the zone", () => {
    expect(pickHelperLine(pick(["opp-char"]), me, opp)).toBe(
      "Select up to 1 from your opponent's Characters"
    );
    expect(pickHelperLine(pick(["my-char"], 1, 1), me, opp)).toBe(
      "Select 1 from your Characters"
    );
    expect(pickHelperLine(pick(["my-leader", "my-char"], 2, 2), me, opp)).toBe(
      "Select 2 from your Leader or Characters"
    );
    expect(pickHelperLine(pick(["my-don"], 1, 3), me, opp)).toBe(
      "Select 1 to 3 from your DON!! cards"
    );
  });

  it("names given DON!! (OPT-1104)", () => {
    const withGiven = player({
      ...me,
      characters: [
        {
          ...instance("my-char", "OP01-016", 0),
          attachedDon: [{ instanceId: "given-1", state: "ACTIVE", attachedTo: "my-char" }],
        },
      ],
    } as unknown as Partial<PlayerState>);
    expect(pickHelperLine(pick(["given-1"], 1, 1), withGiven, opp)).toBe(
      "Select 1 from your given DON!! cards"
    );
  });

  it("names the hand, alone or with a field zone", () => {
    const withHand = player({
      ...me,
      hand: [instance("my-hand", "OP01-016", 0)],
    } as Partial<PlayerState>);
    expect(pickHelperLine(pick(["my-hand"], 1, 1), withHand, opp)).toBe(
      "Select 1 from your hand"
    );
    expect(
      pickHelperLine(pick(["my-hand", "my-char"], 1, 1), withHand, opp)
    ).toBe("Select 1 from your hand or Characters");
  });

  it("reads a pick across both sides as cards on the field", () => {
    expect(pickHelperLine(pick(["my-char", "opp-char"]), me, opp)).toBe(
      "Select up to 1 from Characters on the field"
    );
  });

  it("heads the prompt with the worker's instruction, else the count", () => {
    const base = {
      promptType: "SELECT_TARGET" as const,
      effectDescription: "",
      cards: [],
      validTargets: [],
      countMin: 0,
      countMax: 2,
      ctaLabel: "Confirm",
    };
    expect(
      effectModalHeadline({
        ...base,
        instruction: "KO up to 2 of your opponent's Characters.",
      })
    ).toBe("KO up to 2 of your opponent's Characters");
    expect(effectModalHeadline(base)).toBe("Select up to 2");
    expect(pickCountText(1, 3)).toBe("1 to 3");
  });
});

describe("aggregateTotalText (OPT-1113)", () => {
  const total = (operator: "<=" | ">=" | "==", current: number) => ({
    property: "power" as const,
    operator,
    current,
    limit: 4000,
    met: true,
  });

  it("reads the running total against the limit with thousands separators", () => {
    expect(aggregateTotalText(total("<=", 3000))).toBe(
      "Total power: 3,000/4,000"
    );
    expect(aggregateTotalText(total(">=", 1000))).toBe(
      "Total power: 1,000/4,000"
    );
    expect(aggregateTotalText(total("==", 0))).toBe(
      "Total power: 0/4,000"
    );
  });
});

describe("usesEffectModal for trigger order (OPT-1096)", () => {
  const ordering = {
    promptType: "PLAYER_CHOICE" as const,
    effectDescription: "Choose which effect to activate first",
    choices: [
      { id: "p0-leader:buff:0", label: "Leader: +1000" },
      { id: "p0-char-1:ko:0", label: "Zoro: K.O." },
    ],
  };

  it("keeps the old dialog until the worker sends the effect details", () => {
    expect(usesEffectModal(ordering)).toBe(false);
    expect(
      usesEffectModal({
        ...ordering,
        triggerOrder: {
          entries: [
            { choiceId: "p0-leader:buff:0", cardId: "OP01-001", effectBlockId: "buff", required: true, hasCost: false, zone: "LEADER" },
            { choiceId: "p0-char-1:ko:0", cardId: "OP01-025", effectBlockId: "ko", required: false, hasCost: false, zone: "CHARACTER" },
          ],
        },
      } as PromptOptions)
    ).toBe(true);
  });
});

describe("distinctPickHeadline (OPT-1122)", () => {
  it("drops the count the helper line already gives", () => {
    expect(
      distinctPickHeadline(
        "Select up to 3",
        "Select up to 3 from your Characters",
        3
      )
    ).toBe("Select cards");
    expect(
      distinctPickHeadline("Select 1", "Select 1 from your hand", 1)
    ).toBe("Select a card");
  });

  it("keeps a headline the helper line does not repeat", () => {
    expect(
      distinctPickHeadline(
        "K.O. up to 1 of your opponent's Characters",
        "Select up to 1 from your opponent's Characters",
        1
      )
    ).toBe("K.O. up to 1 of your opponent's Characters");
    expect(distinctPickHeadline("Select up to 3", undefined, 3)).toBe(
      "Select up to 3"
    );
  });
});
