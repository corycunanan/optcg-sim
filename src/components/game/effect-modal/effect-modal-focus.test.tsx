// @vitest-environment jsdom
/**
 * OPT-1114: a prompt takes keyboard focus when it opens, unless the player
 * is typing; otherwise (or when it asks nothing of them) it is announced.
 */
import React, { type PropsWithChildren } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardDb } from "@shared/game-types";

vi.mock("../use-card-tooltip", () => ({
  CardTooltip: ({ children }: PropsWithChildren) => <>{children}</>,
}));

import { EffectModal, type EffectModalProps } from "./effect-modal";

const props: EffectModalProps = {
  cardDb: {} as CardDb,
  source: null,
  origin: { label: "Character effect", opponent: false, cost: false },
  headline: "Activate this effect?",
  actions: [
    { word: "Skip", primary: false, disabled: false, onSelect: vi.fn() },
    { word: "Activate", primary: true, disabled: false, onSelect: vi.fn() },
  ],
  hidden: false,
  onToggleHidden: vi.fn(),
};

const announcement = () =>
  screen.getByTestId("effect-modal-announcement").textContent;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("EffectModal focus and announcement", () => {
  it("moves focus to the modal and labels it with origin and headline", () => {
    render(<EffectModal {...props} />);
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(dialog);
    const label = (dialog.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
    expect(label).toBe("Character effect Activate this effect?");
    act(() => vi.runAllTimers());
    // Focusing the dialog reads its label; the live region stays quiet.
    expect(announcement()).toBe("");
  });

  it("opens compact although it takes focus; keyboard focus opens the text (OPT-1118)", () => {
    render(<EffectModal {...props} effectText="Draw 2 cards." />);
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(dialog);
    expect(dialog.getAttribute("data-expanded")).toBe("false");

    // A click on a button focuses it without a focus ring: still compact.
    const skip = screen.getByRole("button", { name: "Skip" });
    const activate = screen.getByRole("button", { name: "Activate" });
    const matches = vi.spyOn(Element.prototype, "matches");
    matches.mockImplementation(() => false);
    act(() => skip.focus());
    expect(dialog.getAttribute("data-expanded")).toBe("false");

    // Tab to a button shows the ring and opens the text.
    matches.mockImplementation(() => true);
    act(() => activate.focus());
    expect(dialog.getAttribute("data-expanded")).toBe("true");
    matches.mockRestore();
  });

  it("opens the text when the info button takes focus, however it got there", () => {
    render(<EffectModal {...props} effectText="Draw 2 cards." />);
    const dialog = screen.getByRole("dialog");
    const info = screen.getByRole("button", {
      name: "Show the full effect text",
    });
    const matches = vi.spyOn(Element.prototype, "matches");
    matches.mockImplementation(() => false);
    act(() => info.focus());
    expect(dialog.getAttribute("data-expanded")).toBe("true");
    matches.mockRestore();
  });

  it("never takes focus from the chat input and announces instead", () => {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    render(<EffectModal {...props} origin={{ ...props.origin, cost: true }} />);
    expect(document.activeElement).toBe(input);
    act(() => vi.runAllTimers());
    expect(announcement()).toBe("Character effect, Cost: Activate this effect?");
  });

  it("announces without focus when the view asks nothing of the player", () => {
    render(<EffectModal {...props} takeFocus={false} actions={[]} />);
    expect(document.activeElement).toBe(document.body);
    act(() => vi.runAllTimers());
    expect(announcement()).toBe("Character effect: Activate this effect?");
  });

  it("does not take focus while Look at board hides it", () => {
    render(<EffectModal {...props} hidden />);
    expect(document.activeElement).toBe(document.body);
  });

  it("takes focus once per prompt, not on every render", () => {
    const { rerender } = render(<EffectModal {...props} />);
    const elsewhere = document.createElement("button");
    document.body.append(elsewhere);
    elsewhere.focus();
    rerender(<EffectModal {...props} headline="Choose a card" />);
    expect(document.activeElement).toBe(elsewhere);
  });
});
