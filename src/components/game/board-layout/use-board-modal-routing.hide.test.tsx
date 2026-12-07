import React from "react";
import { act, create } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { CardDb, PromptOptions } from "@shared/game-types";
import { useBoardModalRouting } from "./use-board-modal-routing";

const prompt = {
  promptType: "OPTIONAL_EFFECT",
  effectDescription: "Use this effect?",
} as PromptOptions;

type Routing = ReturnType<typeof useBoardModalRouting>;

function Probe({
  promptId,
  onRender,
}: {
  promptId: string | null;
  onRender: (routing: Routing) => void;
}) {
  onRender(
    useBoardModalRouting({
      activePrompt: prompt,
      activePromptId: promptId,
      promptBlocked: false,
      me: null,
      opp: null,
      cardDb: {} as CardDb,
      onAction: vi.fn(),
    }),
  );
  return null;
}

describe("useBoardModalRouting hide state (OPT-1089)", () => {
  it("hides the current prompt only, and shows it again", () => {
    let routing!: Routing;
    const onRender = (next: Routing) => {
      routing = next;
    };
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(<Probe promptId="p1" onRender={onRender} />);
    });
    expect(routing.isPromptHidden).toBe(false);
    act(() => routing.hidePrompt());
    expect(routing.isPromptHidden).toBe(true);
    act(() => routing.showPrompt());
    expect(routing.isPromptHidden).toBe(false);

    act(() => routing.hidePrompt());
    act(() => {
      renderer.update(<Probe promptId="p2" onRender={onRender} />);
    });
    // A new prompt of the same type opens in full.
    expect(routing.isPromptHidden).toBe(false);
  });
});
