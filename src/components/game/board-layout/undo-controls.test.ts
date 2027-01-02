import { describe, expect, it } from "vitest";
import type { UndoView } from "@shared/game-types";
import { incomingUndoRequest, resolveUndoButton } from "./undo-controls";

const view = (over: Partial<UndoView>): UndoView => ({
  mode: "ASK_AFTER_REVEAL",
  kind: "none",
  request: null,
  ...over,
});

describe("undo controls (OPT-1179)", () => {
  it("falls back to canUndo when the worker sends no undo view", () => {
    expect(resolveUndoButton(undefined, true, 0)).toEqual({ kind: "free", stepLabel: null });
    expect(resolveUndoButton(undefined, false, 0)).toBeNull();
  });

  it("offers a free undo, an ask with its reason, or nothing", () => {
    expect(resolveUndoButton(view({ kind: "free", stepLabel: "played Nami" }), false, 0)).toEqual({
      kind: "free",
      stepLabel: "played Nami",
    });
    expect(resolveUndoButton(view({ kind: "ask", reason: "REVEAL", stepLabel: "drew" }), false, 0)).toMatchObject({
      kind: "ask",
      reason: "A card was revealed, so your opponent has to agree.",
    });
    expect(resolveUndoButton(view({ kind: "none" }), true, 0)).toBeNull();
  });

  it("lets the requester withdraw and shows the opponent the request", () => {
    const pending = view({ request: { requester: 0, stepLabel: "attacked with Zoro" } });
    expect(resolveUndoButton(pending, false, 0)).toEqual({ kind: "withdraw", stepLabel: "attacked with Zoro" });
    expect(resolveUndoButton(pending, false, 1)).toBeNull();
    expect(incomingUndoRequest(pending, 1)).toEqual({ stepLabel: "attacked with Zoro" });
    expect(incomingUndoRequest(pending, 0)).toBeNull();
    expect(incomingUndoRequest(pending, null)).toBeNull();
  });
});
