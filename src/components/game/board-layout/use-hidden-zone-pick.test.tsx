// @vitest-environment jsdom
/**
 * OPT-1093: hidden-zone picks answer in the board-center fan. The hook owns
 * the staged picks, the order step of a look, and the modal's buttons.
 */
import React from "react";
import { act, create } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type {
  ArrangeTopCardsPrompt,
  CardDb,
  CardInstance,
  GameAction,
  PromptOptions,
  SelectTargetPrompt,
} from "@shared/game-types";
import type { DeckLook } from "@/lib/game/deck-look";
import {
  useHiddenZonePick,
  type HiddenZonePickState,
} from "./use-hidden-zone-pick";

const cardDb = {} as CardDb;
const NO_VISIBLE: ReadonlySet<string> = new Set();

function card(instanceId: string, zone: CardInstance["zone"], owner: 0 | 1 = 0): CardInstance {
  return {
    instanceId,
    cardId: "OP01-010",
    zone,
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: owner,
    owner,
  };
}

function renderPick(
  prompt: PromptOptions,
  looks: DeckLook[] = [],
  visibleIds: ReadonlySet<string> = NO_VISIBLE,
  db: CardDb = cardDb
) {
  const onAction = vi.fn<(action: GameAction) => void>();
  const resultRef: { current: HiddenZonePickState | null } = { current: null };
  const report = (state: HiddenZonePickState | null) => {
    resultRef.current = state;
  };
  function Probe({ onState }: { onState: typeof report }) {
    onState(
      useHiddenZonePick({
        prompt,
        visibleIds,
        cardDb: db,
        onAction,
        viewerIndex: 0,
        looks,
      })
    );
    return null;
  }
  act(() => {
    create(<Probe onState={report} />);
  });
  const press = (word: string) =>
    act(() => {
      const button = resultRef.current?.buttons.find((b) => b.word === word);
      if (!button) throw new Error(`no ${word} button`);
      button.onSelect();
    });
  return { result: resultRef, onAction, press };
}

describe("useHiddenZonePick: SELECT_TARGET from the trash", () => {
  const trash = [card("t1", "TRASH"), card("t2", "TRASH"), card("t3", "TRASH")];
  const prompt: SelectTargetPrompt = {
    promptType: "SELECT_TARGET",
    cards: trash,
    validTargets: ["t1", "t3"],
    effectDescription: "",
    countMin: 0,
    countMax: 1,
    ctaLabel: "Confirm",
  };

  it("labels each card and shows Skip + Confirm for an up to N pick", () => {
    const { result } = renderPick(prompt);
    expect(result.current?.slots.map((s) => [s.state, s.label])).toEqual([
      ["eligible", "Eligible"],
      ["ineligible", "Not eligible"],
      ["eligible", "Eligible"],
    ]);
    expect(result.current?.helper).toBe("Select up to 1 from your trash");
    expect(result.current?.buttons.map((b) => [b.word, b.disabled])).toEqual([
      ["Skip", false],
      ["Confirm", true],
    ]);
  });

  it("drops the earlier pick past the limit and confirms the latest", () => {
    const { result, onAction, press } = renderPick(prompt);
    act(() => result.current?.toggle("t1"));
    act(() => result.current?.toggle("t3"));
    act(() => result.current?.toggle("t2"));
    expect(result.current?.slots.map((s) => s.state)).toEqual([
      "eligible",
      "ineligible",
      "selected",
    ]);
    press("Confirm");
    expect(onAction).toHaveBeenCalledWith({
      type: "SELECT_TARGET",
      selectedInstanceIds: ["t3"],
    });
  });

  it("Skip sends an empty pick", () => {
    const { onAction, press } = renderPick(prompt);
    press("Skip");
    expect(onAction).toHaveBeenCalledWith({ type: "SELECT_TARGET", selectedInstanceIds: [] });
  });
});

describe("useHiddenZonePick: ARRANGE_TOP_CARDS (look at the top 4)", () => {
  const deck = ["d1", "d2", "d3", "d4"].map((id) => card(id, "DECK"));
  const prompt: ArrangeTopCardsPrompt = {
    promptType: "ARRANGE_TOP_CARDS",
    cards: deck,
    effectDescription: "",
    canSendToBottom: true,
    restDestination: "BOTTOM",
    validTargets: ["d2", "d4"],
    maxKeep: 1,
  };

  const look = {
    id: "0-1",
    instanceIds: ["d1", "d2", "d3", "d4"],
    cardIds: ["OP01-010", "OP01-010", "OP01-010", "OP01-010"],
  } as DeckLook;

  it("names the deck without a look, and the top N over one", () => {
    expect(renderPick(prompt).result.current?.helper).toBe(
      "Select up to 1 from your deck"
    );
    expect(renderPick(prompt, [look]).result.current?.helper).toBe(
      "Select up to 1 from the top 4 of your deck"
    );
  });

  it("picks, then orders the rest and confirms both at once", () => {
    const { result, onAction, press } = renderPick(prompt);
    act(() => result.current?.toggle("d4"));
    press("Confirm");
    expect(result.current?.step).toBe("order");
    expect(result.current?.helper).toBe(
      "Drag to set the order. The left card ends up on top."
    );
    expect(result.current?.order).toEqual(["d1", "d2", "d3"]);
    expect(result.current?.buttons.map((b) => b.word)).toEqual(["Back", "Confirm"]);
    act(() => result.current?.move("d3", 0));
    press("Confirm");
    expect(onAction).toHaveBeenCalledWith({
      type: "ARRANGE_TOP_CARDS",
      keptCardInstanceId: "d4",
      keptCardInstanceIds: ["d4"],
      orderedInstanceIds: ["d3", "d1", "d2"],
      destination: "bottom",
    });
  });

  it("Back returns to the pick with the pick kept", () => {
    const { result, press } = renderPick(prompt);
    act(() => result.current?.toggle("d2"));
    press("Confirm");
    press("Back");
    expect(result.current?.step).toBe("pick");
    expect(result.current?.slots.find((s) => s.card.instanceId === "d2")?.state).toBe(
      "selected"
    );
  });

  it("offers Top and Bottom as click buttons when the rest may go either way", () => {
    const { result, onAction, press } = renderPick({
      ...prompt,
      restDestination: "TOP_OR_BOTTOM",
    });
    press("Skip");
    expect(result.current?.buttons.map((b) => b.word)).toEqual(["Back", "Top", "Bottom"]);
    press("Top");
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ destination: "top", keptCardInstanceIds: [] })
    );
  });

  it("commits at once when the rest's order is discarded", () => {
    const { result, onAction, press } = renderPick({ ...prompt, restOrderMatters: false });
    act(() => result.current?.toggle("d2"));
    press("Confirm");
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ keptCardInstanceIds: ["d2"] })
    );
  });
});

describe("useHiddenZonePick: two zones (Prompt Spec §6.3)", () => {
  const cards = [card("h1", "HAND"), card("t1", "TRASH"), card("t2", "TRASH")];
  const prompt: SelectTargetPrompt = {
    promptType: "SELECT_TARGET",
    cards,
    validTargets: ["h1", "t1", "t2"],
    effectDescription: "",
    countMin: 1,
    countMax: 1,
    ctaLabel: "Confirm",
  };

  it("fans the trash, offers the hand in place, and names both zones", () => {
    const { result } = renderPick(prompt, [], new Set(["h1"]));
    expect(result.current?.slots.map((s) => s.card.instanceId)).toEqual(["t1", "t2"]);
    expect(result.current?.placeById?.get("h1")).toMatchObject({ eligible: true, selected: false });
    expect(result.current?.helper).toBe("Select 1 from your hand or trash");
  });

  it("shares one limit: a hand pick drops the trash pick", () => {
    const { result, onAction, press } = renderPick(prompt, [], new Set(["h1"]));
    act(() => result.current?.toggle("t1"));
    // Full, yet the hand card stays pickable rather than greyed out.
    expect(result.current?.placeById?.get("h1")).toMatchObject({
      eligible: true,
      disabledReason: null,
    });
    act(() => result.current?.toggle("h1"));
    expect(result.current?.placeById?.get("h1")?.selected).toBe(true);
    expect(result.current?.slots.find((s) => s.card.instanceId === "t1")?.state).toBe("eligible");
    press("Confirm");
    expect(onAction).toHaveBeenCalledWith({ type: "SELECT_TARGET", selectedInstanceIds: ["h1"] });
  });

  it("dims a card that shares a name with a pick: Same name", () => {
    const db = {
      "OP01-010": { name: "Koala", color: ["Blue"] },
      "OP01-011": { name: "Nami", color: ["Blue"] },
    } as unknown as CardDb;
    const deck = [card("d1", "DECK"), { ...card("t1", "TRASH"), cardId: "OP01-011" }, card("t2", "TRASH")];
    const unique: SelectTargetPrompt = {
      ...prompt,
      cards: deck,
      validTargets: ["d1", "t1", "t2"],
      countMin: 0,
      countMax: 3,
      uniquenessConstraint: { field: "name" },
    };
    const { result } = renderPick(unique, [], NO_VISIBLE, db);
    expect(result.current?.pick.layout).toBe("grid");
    act(() => result.current?.toggle("d1"));
    expect(
      result.current?.slots.map((s) => [s.card.instanceId, s.state, s.label])
    ).toEqual([
      ["d1", "selected", "Eligible"],
      ["t1", "eligible", "Eligible"],
      ["t2", "ineligible", "Same name"],
    ]);
  });

  it("blocks a swap at the limit that would leave two picks with one name", () => {
    const db = {
      "OP01-010": { name: "Koala", color: ["Blue"] },
      "OP01-011": { name: "Nami", color: ["Blue"] },
    } as unknown as CardDb;
    const nami = (id: string, zone: CardInstance["zone"]) => ({ ...card(id, zone), cardId: "OP01-011" });
    const mixed = [card("h1", "HAND"), card("d1", "DECK"), nami("t1", "TRASH"), card("t2", "TRASH"), nami("t3", "TRASH")];
    const unique: SelectTargetPrompt = {
      ...prompt,
      cards: mixed,
      validTargets: ["h1", "d1", "t1", "t2", "t3"],
      countMin: 0,
      countMax: 2,
      uniquenessConstraint: { field: "name" },
    };
    const { result, onAction, press } = renderPick(unique, [], new Set(["h1"]), db);
    act(() => result.current?.toggle("t1")); // Nami
    act(() => result.current?.toggle("d1")); // Koala, pick now full
    const slot = (id: string) => result.current?.slots.find((s) => s.card.instanceId === id);
    // Picking a Koala would drop Nami and keep Koala d1: refused.
    expect(slot("t2")).toMatchObject({ state: "ineligible", label: "Same name" });
    expect(result.current?.placeById?.get("h1")).toMatchObject({ eligible: false });
    expect(result.current?.placeById?.get("h1")?.disabledReason).toMatch(/Koala/);
    act(() => result.current?.toggle("t2"));
    act(() => result.current?.toggle("h1"));
    // Picking the other Nami drops the first Nami: allowed.
    expect(slot("t3")?.state).toBe("eligible");
    act(() => result.current?.toggle("t3"));
    press("Confirm");
    expect(onAction).toHaveBeenCalledWith({ type: "SELECT_TARGET", selectedInstanceIds: ["d1", "t3"] });
  });
});

describe("useHiddenZonePick: blind opponent-hand pick (OPT-1098)", () => {
  // The server sends opaque tokens in its own shuffled order (OPT-838).
  const tokens = [4, 7, 1, 9, 2, 6, 3, 8, 5].map((n) => ({
    ...card(`blind-x-${n}`, "HAND", 1),
    cardId: "hidden",
  }));
  const prompt: SelectTargetPrompt = {
    promptType: "SELECT_TARGET",
    cards: tokens,
    validTargets: tokens.map((c) => c.instanceId),
    blindSelection: true,
    effectDescription: "",
    countMin: 1,
    countMax: 1,
    ctaLabel: "Confirm",
  };

  it("keeps the server's order and shows every card face down, unlabelled", () => {
    const { result } = renderPick(prompt);
    expect(result.current?.pick).toMatchObject({ layout: "fan", blind: true });
    expect(result.current?.slots.map((s) => s.card.instanceId)).toEqual(
      tokens.map((c) => c.instanceId)
    );
    expect(result.current?.slots.every((s) => s.faceDown && s.label === null)).toBe(true);
    expect(result.current?.helper).toBe("Select 1 from your opponent's hand");
  });

  it("is mandatory for an exact number: Confirm only, and it sends the token", () => {
    const { result, onAction, press } = renderPick(prompt);
    expect(result.current?.buttons.map((b) => b.word)).toEqual(["Confirm"]);
    act(() => result.current?.toggle("blind-x-9"));
    press("Confirm");
    expect(onAction).toHaveBeenCalledWith({
      type: "SELECT_TARGET",
      selectedInstanceIds: ["blind-x-9"],
    });
  });
});
