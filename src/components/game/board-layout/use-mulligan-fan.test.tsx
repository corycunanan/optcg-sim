// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardInstance, GameAction } from "@shared/game-types";
import type { MulliganView } from "@/lib/game/mulligan-motion";
import { useMulliganFan } from "./use-mulligan-fan";

function card(instanceId: string): CardInstance {
  return {
    instanceId,
    cardId: "OP01-001",
    zone: "HAND",
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: 0,
    owner: 0,
  };
}

const OPENING = ["a", "b", "c", "d", "e"].map(card);
const REDRAWN = ["f", "g", "h", "i", "j"].map(card);
const DECIDE: MulliganView = { kind: "decide" };

interface Props {
  view: MulliganView | null;
  hand: CardInstance[];
}

function setup(initial: Props) {
  const onAction = vi.fn<(action: GameAction) => void>();
  const hook = renderHook(
    (props: Props) =>
      useMulliganFan({ ...props, promptId: "prompt-1", onAction }),
    { initialProps: initial }
  );
  return { ...hook, onAction };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useMulliganFan", () => {
  it("opens the fan with the hand hidden from the first render", () => {
    const { result } = setup({ view: DECIDE, hand: OPENING });
    expect(result.current.stage).toBe("enter");
    expect(result.current.cards.map((c) => c.instanceId)).toEqual(
      OPENING.map((c) => c.instanceId)
    );
    expect(result.current.handHidden).toBe(true);
    expect(result.current.modal).toBe("decide");
    // Buttons wait until the cards have landed.
    expect(result.current.canAnswer).toBe(false);
  });

  it("keeps: sends KEEP once and flies the fan into the hand", () => {
    const { result, onAction, rerender } = setup({
      view: DECIDE,
      hand: OPENING,
    });
    act(() => result.current.onMoveDone("enter"));
    expect(result.current.stage).toBe("fan");
    expect(result.current.canAnswer).toBe(true);
    expect(result.current.scrim).toBe(true);

    act(() => result.current.confirm());
    expect(onAction).toHaveBeenCalledExactlyOnceWith({
      type: "PLAYER_CHOICE",
      choiceId: "KEEP",
    });
    expect(result.current.stage).toBe("keep");
    expect(result.current.scrim).toBe(false);
    expect(result.current.handHidden).toBe(true);

    // The server moves on to the opponent's decision.
    rerender({ view: { kind: "waiting", viewerDecided: true }, hand: OPENING });
    act(() => result.current.onMoveDone("keep"));
    expect(result.current.stage).toBe("done");
    expect(result.current.handHidden).toBe(false);
    expect(result.current.modal).toBe("waiting");
  });

  it("does not reopen for the prompt already answered", () => {
    const { result, rerender } = setup({ view: DECIDE, hand: OPENING });
    act(() => result.current.onMoveDone("enter"));
    act(() => result.current.confirm());
    act(() => result.current.onMoveDone("keep"));
    // The server's reply has not arrived yet: the prompt is still there.
    rerender({ view: DECIDE, hand: OPENING });
    expect(result.current.stage).toBe("done");
    expect(result.current.fanOpen).toBe(false);
  });

  it("mulligans: back to the deck, riffle, new hand dealt, held, then to the hand", () => {
    const { result, onAction, rerender } = setup({
      view: DECIDE,
      hand: OPENING,
    });
    act(() => result.current.onMoveDone("enter"));
    act(() => result.current.mulligan());
    expect(onAction).toHaveBeenCalledExactlyOnceWith({
      type: "PLAYER_CHOICE",
      choiceId: "REDRAW",
    });
    expect(result.current.stage).toBe("return");
    expect(result.current.modal).toBe("redraw");
    expect(result.current.ownsDeck).toBe(true);

    act(() => result.current.onMoveDone("return"));
    expect(result.current.stage).toBe("shuffle");
    expect(result.current.shuffleNonce).toBe(1);
    expect(result.current.fanOpen).toBe(false);

    // The new hand arrives during the riffle; the deal waits for it to end.
    rerender({ view: null, hand: REDRAWN });
    expect(result.current.stage).toBe("shuffle");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.stage).toBe("deal");
    expect(result.current.cards.map((c) => c.instanceId)).toEqual(
      REDRAWN.map((c) => c.instanceId)
    );

    act(() => result.current.onMoveDone("deal"));
    expect(result.current.stage).toBe("hold");
    expect(result.current.canAnswer).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.stage).toBe("keep");
    act(() => result.current.onMoveDone("keep"));
    expect(result.current.stage).toBe("done");
    expect(result.current.handHidden).toBe(false);
    expect(result.current.ownsDeck).toBe(false);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("stops waiting when the new hand never arrives", () => {
    const { result } = setup({ view: DECIDE, hand: OPENING });
    act(() => result.current.onMoveDone("enter"));
    act(() => result.current.mulligan());
    act(() => result.current.onMoveDone("return"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.stage).toBe("shuffle");
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(result.current.stage).toBe("done");
  });

  it("keeps the hand in the deck while the opponent decides first", () => {
    const { result } = setup({
      view: { kind: "waiting", viewerDecided: false },
      hand: OPENING,
    });
    expect(result.current.stage).toBe("idle");
    expect(result.current.handHidden).toBe(true);
    expect(result.current.modal).toBe("waiting");
    expect(result.current.fanOpen).toBe(false);
  });

  it("ignores answers while the cards are still flying in", () => {
    const { result, onAction } = setup({ view: DECIDE, hand: OPENING });
    act(() => result.current.confirm());
    act(() => result.current.mulligan());
    expect(onAction).not.toHaveBeenCalled();
  });
});
