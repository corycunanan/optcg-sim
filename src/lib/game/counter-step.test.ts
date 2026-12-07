import { describe, expect, it } from "vitest";
import type { CardData, CardInstance, PromptOptions } from "@shared/game-types";
import {
  answersCounterEventPick,
  counterAction,
  counterEventTargetsOwnCard,
  counterNeedsTarget,
  counterUsability,
} from "./counter-step";

const event = (effectText: string, cost = 1) =>
  ({ id: "EV-1", type: "Event", effectText, cost, counter: null }) as unknown as CardData;
const character = (counter: number | null) =>
  ({ id: "CH-1", type: "Character", effectText: "", cost: 2, counter }) as unknown as CardData;
const inst = (instanceId: string, extra: Partial<CardInstance> = {}) =>
  ({ instanceId, cardId: "X", zone: "HAND", ...extra }) as CardInstance;

const BUFF = event(
  "[Counter] Up to 1 of your Leader or Character cards gains +4000 power during this battle.",
);
const KO = event("[Counter] K.O. up to 1 of your opponent's Characters with a cost of 2 or less.");

describe("counterEventTargetsOwnCard (Prompt Spec §7.3)", () => {
  it("reads an Event that targets your own Leader or Character", () => {
    expect(counterEventTargetsOwnCard(BUFF)).toBe(true);
    expect(counterNeedsTarget(BUFF)).toBe(true);
  });
  it("leaves an Event that affects the opponent's cards untargeted", () => {
    expect(counterEventTargetsOwnCard(KO)).toBe(false);
    expect(counterNeedsTarget(KO)).toBe(false);
  });
  it("only reads the [Counter] clause", () => {
    expect(
      counterEventTargetsOwnCard(
        event("[Counter] Draw 1 card. [Trigger] Up to 1 of your Leader or Character cards gains +1000 power."),
      ),
    ).toBe(false);
  });
});

describe("counterUsability", () => {
  it("needs a Counter value on a Character", () => {
    expect(counterUsability(inst("a"), character(2000)).usable).toBe(true);
    expect(counterUsability(inst("a"), character(null))).toEqual({
      usable: false,
      reason: "This card has no Counter.",
    });
    expect(counterUsability(inst("a", { effectiveCounter: 1000 }), character(null)).usable).toBe(true);
  });
  it("dims a Counter Event the defender cannot pay for", () => {
    expect(counterUsability(inst("e"), event(BUFF.effectText, 2), { availableDon: 1 })).toEqual({
      usable: false,
      reason: "Need 1 more DON",
    });
    expect(counterUsability(inst("e"), event(BUFF.effectText, 2), { availableDon: 2 }).usable).toBe(true);
  });
  it("rejects a non-Counter Event and a Stage without a granted Counter", () => {
    expect(counterUsability(inst("e"), event("[Main] Draw 1 card.")).usable).toBe(false);
    const stage = { type: "Stage", effectText: "", counter: null } as unknown as CardData;
    expect(counterUsability(inst("s", { effectiveCounter: 3000 }), stage).usable).toBe(false);
    expect(
      counterUsability(inst("s", { effectiveCounter: 3000 }), stage, { stageCounterGranted: true }).usable,
    ).toBe(true);
  });
});

describe("counterAction", () => {
  it("gives a Character Counter to the chosen target", () => {
    expect(counterAction(inst("c"), character(1000), "leader", "leader")).toEqual({
      type: "USE_COUNTER",
      cardInstanceId: "c",
      counterTargetInstanceId: "leader",
    });
    expect(counterAction(inst("c"), character(1000), null, "leader")).toBeNull();
  });
  it("activates an untargeted Event against the attacked card", () => {
    expect(counterAction(inst("e"), KO, null, "leader")).toEqual({
      type: "USE_COUNTER_EVENT",
      cardInstanceId: "e",
      counterTargetInstanceId: "leader",
    });
  });
});

describe("answersCounterEventPick", () => {
  const pick = (overrides: Record<string, unknown> = {}) =>
    ({
      promptType: "SELECT_TARGET",
      cards: [],
      validTargets: ["leader", "char-1"],
      effectDescription: "",
      countMin: 0,
      countMax: 1,
      ctaLabel: "Confirm",
      sourceCard: { cardId: "EV-1", instanceId: "ev" },
      ...overrides,
    }) as PromptOptions;
  const pending = { eventCardId: "EV-1", targetInstanceId: "leader" };

  it("answers the Event's own single pick that offers the dropped card", () => {
    expect(answersCounterEventPick(pick(), pending)).toBe(true);
  });
  it("leaves other prompts alone", () => {
    expect(answersCounterEventPick(pick({ countMax: 2 }), pending)).toBe(false);
    expect(answersCounterEventPick(pick({ validTargets: ["char-1"] }), pending)).toBe(false);
    expect(answersCounterEventPick(pick({ sourceCard: { cardId: "OTHER", instanceId: "o" } }), pending)).toBe(false);
    expect(answersCounterEventPick(pick(), null)).toBe(false);
    expect(answersCounterEventPick(null, pending)).toBe(false);
  });
});
