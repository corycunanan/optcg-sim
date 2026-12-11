// @vitest-environment jsdom
import React, {
  type ButtonHTMLAttributes,
  type PropsWithChildren,
} from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { CardDb } from "@shared/game-types";

vi.mock("../use-card-tooltip", () => ({
  CardTooltip: ({ children }: PropsWithChildren) => <>{children}</>,
}));

vi.mock("../game-button", () => ({
  GameButton: ({
    children,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...props}>{children}</button>
  ),
}));

import { MulliganModal } from "./mulligan-modal";

const cardDb = {} as CardDb;

const render = (element: React.ReactElement) => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  return renderer;
};

const text = (renderer: ReactTestRenderer) => JSON.stringify(renderer.toJSON());
const button = (renderer: ReactTestRenderer, action: string) =>
  renderer.root.findAll(
    (node) => node.type === "button" && node.props["data-action"] === action
  );

describe("MulliganModal", () => {
  it("asks Keep this hand? with Mulligan and Confirm, and no Look at board", () => {
    const onConfirm = vi.fn();
    const onMulligan = vi.fn();
    const modal = render(
      <MulliganModal
        mode="decide"
        cardDb={cardDb}
        canAnswer
        onConfirm={onConfirm}
        onMulligan={onMulligan}
      />
    );
    expect(text(modal)).toContain("Opening hand");
    expect(text(modal)).toContain("Keep this hand?");
    expect(text(modal)).toContain("Or mulligan once");
    expect(button(modal, "look-at-board")).toHaveLength(0);

    act(() => button(modal, "choice-mulligan")[0].props.onClick());
    expect(onMulligan).toHaveBeenCalledOnce();
    act(() => button(modal, "confirm")[0].props.onClick());
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("disables both answers until the hand rests in the fan", () => {
    const modal = render(
      <MulliganModal
        mode="decide"
        cardDb={cardDb}
        canAnswer={false}
        onConfirm={vi.fn()}
        onMulligan={vi.fn()}
      />
    );
    expect(button(modal, "confirm")[0].props.disabled).toBe(true);
    expect(button(modal, "choice-mulligan")[0].props.disabled).toBe(true);
  });

  it("has no buttons while the new hand is drawn or the opponent decides", () => {
    for (const mode of ["redraw", "waiting"] as const) {
      const modal = render(
        <MulliganModal
          mode={mode}
          cardDb={cardDb}
          canAnswer={false}
          onConfirm={vi.fn()}
          onMulligan={vi.fn()}
        />
      );
      expect(modal.root.findAllByType("button")).toHaveLength(0);
      expect(text(modal)).toContain(
        mode === "redraw"
          ? "Drawing 5 new cards"
          : "Opponent is deciding on their opening hand"
      );
    }
  });
});
