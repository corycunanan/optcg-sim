// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { GameAction, PromptOptions } from "@shared/game-types";
import { useOptionChoice } from "./use-option-choice";

const effectChoice: PromptOptions = {
  promptType: "PLAYER_CHOICE",
  effectDescription: "[On Play] Choose one: • Draw 1 card. • Rest this Character.",
  choices: [
    { id: "0", label: "Draw 1 card" },
    { id: "1", label: "Rest this Character" },
  ],
};

const costChoice: PromptOptions = {
  promptType: "PLAYER_CHOICE",
  effectDescription: "Choose a cost to pay",
  choices: [
    { id: "0", label: "Trash 1 card from your hand" },
    { id: "1", label: "Rest this Leader" },
  ],
};

describe("useOptionChoice (OPT-1094)", () => {
  it("commits a choice between effects on click", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const { result } = renderHook(() =>
      useOptionChoice(effectChoice, "p1", onAction)
    );
    expect(result.current?.mode).toBe("click");
    act(() => result.current?.pick("1"));
    expect(onAction).toHaveBeenCalledWith({
      type: "PLAYER_CHOICE",
      choiceId: "1",
    });
  });

  it("stages a cost choice until Confirm, and Reset clears it", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const { result } = renderHook(() =>
      useOptionChoice(costChoice, "p1", onAction)
    );
    expect(result.current?.mode).toBe("select");
    act(() => result.current?.pick("1"));
    expect(onAction).not.toHaveBeenCalled();
    expect(result.current?.selectedId).toBe("1");
    act(() => result.current?.clear());
    expect(result.current?.selectedId).toBeNull();
    act(() => result.current?.pick("0"));
    act(() => result.current?.confirm());
    expect(onAction).toHaveBeenCalledWith({
      type: "PLAYER_CHOICE",
      choiceId: "0",
    });
  });

  it("never carries a staged pick into the next prompt", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const { result, rerender } = renderHook(
      ({ id }) => useOptionChoice(costChoice, id, onAction),
      { initialProps: { id: "p1" } }
    );
    act(() => result.current?.pick("1"));
    rerender({ id: "p2" });
    expect(result.current?.selectedId).toBeNull();
  });

  it("is null for prompts without option cards", () => {
    const { result } = renderHook(() =>
      useOptionChoice(
        {
          promptType: "PLAYER_CHOICE",
          effectDescription: "",
          choices: [
            { id: "0", label: "Top" },
            { id: "1", label: "Bottom" },
          ],
        },
        "p1",
        vi.fn()
      )
    );
    expect(result.current).toBeNull();
  });
});
