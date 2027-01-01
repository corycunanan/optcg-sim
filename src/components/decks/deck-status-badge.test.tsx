// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeckProblem } from "@/lib/deck-builder/deck-problems";
import { DeckStatusBadge } from "./deck-status-badge";

afterEach(cleanup);

const problems: DeckProblem[] = [
  { id: "deck-size", parts: [{ text: "Add 12 more cards." }] },
  {
    id: "ban-status",
    parts: [
      { text: "Banned: " },
      { text: "Nami", cardId: "OP01-016" },
      { text: "." },
    ],
  },
];

const trigger = () =>
  screen.getByRole("button", {
    name: "Not legal, 38/50 cards. Show deck problems.",
  });

describe("DeckStatusBadge", () => {
  it("is plain text once the deck is legal", () => {
    render(<DeckStatusBadge totalCards={50} problems={[]} />);

    expect(screen.getByText("Ready")).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reads Not legal for a ban, with the count until there are 50", async () => {
    const { rerender } = render(
      <DeckStatusBadge totalCards={38} problems={problems} />
    );
    expect(screen.getByText("Not legal")).toBeDefined();
    expect(screen.getByText("38/50 cards")).toBeDefined();

    rerender(
      <DeckStatusBadge
        totalCards={50}
        problems={[{ id: "banned-pair", parts: [{ text: "Nami and Usopp" }] }]}
      />
    );
    expect(screen.queryByText("50/50 cards")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Not legal. Show deck problems." })
    );
    expect(screen.getByRole("dialog", { name: "Not legal" })).toBeDefined();
  });

  it("stays a yellow count for a 50-card deck that breaks another rule", () => {
    const tooMany = { id: "copy-limit", parts: [{ text: "Too many copies" }] };
    render(<DeckStatusBadge totalCards={50} problems={[tooMany]} />);
    expect(screen.queryByText("Not legal")).toBeNull();

    expect(screen.getByText("50/50 cards").className).toContain(
      "bg-card-yellow"
    );
    expect(screen.queryByText("Ready")).toBeNull();
  });

  it("opens the list from mouse and keyboard without reaching the tile", async () => {
    const user = userEvent.setup();
    const openDeck = vi.fn();
    render(
      <div onClick={openDeck} onKeyDown={openDeck}>
        <DeckStatusBadge totalCards={38} problems={problems} />
      </div>
    );

    await user.click(trigger());
    const list = screen.getByRole("dialog", { name: "Not legal" });
    expect(list.textContent).toContain("Add 12 more cards.");
    await user.click(screen.getByText("Add 12 more cards."));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    trigger().focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(openDeck).not.toHaveBeenCalled();
  });

  it("closes itself when the deck becomes legal", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <DeckStatusBadge totalCards={38} problems={problems} />
    );
    await user.click(trigger());
    rerender(<DeckStatusBadge totalCards={50} problems={[]} />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Ready")).toBeDefined();
  });

  it("hands over a pressed card name after the list closes", async () => {
    const user = userEvent.setup();
    const onCardSelect = vi.fn();
    render(
      <DeckStatusBadge
        totalCards={38}
        problems={problems}
        onCardSelect={onCardSelect}
      />
    );
    await user.click(trigger());
    await user.click(screen.getByRole("button", { name: "Nami" }));

    await waitFor(() => expect(onCardSelect).toHaveBeenCalledWith("OP01-016"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).not.toBe(trigger());
  });
});
