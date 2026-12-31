// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { toTooltipCard } from "@/lib/cards/tooltip-card";
import type { DeckPageCard, DeckPageData } from "@/lib/decks/deck-page";
import { parseDeckPreview } from "@/lib/decks/deck-preview";
import { DeckPageView } from "./deck-page-view";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
const api = vi.hoisted(() => ({
  apiPatch: vi.fn(),
  apiPost: vi.fn(),
  apiDelete: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  ...api,
}));

function card(id: string, quantity: number, type = "Character"): DeckPageCard {
  return {
    cardId: id,
    name: `Card ${id}`,
    type,
    cost: 1,
    quantity,
    imageUrl: `/${id}.png`,
    tooltip: toTooltipCard({
      id,
      name: `Card ${id}`,
      type: type as "Character",
      color: ["Red"],
      cost: 1,
      power: 1000,
      counter: null,
      life: type === "Leader" ? 4 : null,
      attribute: [],
      traits: [],
      effectText: "",
      triggerText: null,
      imageUrl: `/${id}.png`,
    }),
  };
}

const DECK: DeckPageData = {
  id: "deck-1",
  name: "Red Zoro",
  totalCards: 50,
  problems: [],
  leader: card("L1", 1, "Leader"),
  cards: [card("C1", 4), card("C2", 1), card("E1", 45, "Event")],
  sleeveUrl: "/sleeve.png",
  donArtUrl: null,
  donBackUrl: null,
  testOrder: null,
};

const show = (deck: Partial<DeckPageData> = {}) =>
  render(
    <DeckPageView deck={{ ...DECK, ...deck }} initialPreview={undefined} />
  );
const art = (container: HTMLElement, id: string) =>
  container.querySelectorAll(`img[src="/${id}.png"]`).length;
const openMenu = async (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const pick = async (item: string) => {
  await openMenu("Deck settings");
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
};

beforeEach(() => {
  api.apiPatch.mockResolvedValue({ data: { id: "deck-1" } });
  api.apiPost.mockResolvedValue({ data: { id: "deck-2" } });
  api.apiDelete.mockResolvedValue({ success: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("cards", () => {
  it("shows every copy, but only one tab stop for each card", () => {
    const { container } = show();

    expect(art(container, "C1")).toBe(4);
    expect(art(container, "C2")).toBe(1);
    expect(container.querySelectorAll("[data-tile-art]")).toHaveLength(4);
    expect(
      screen.getByRole("img", { name: "DON!! deck, 10 cards" })
    ).toBeTruthy();
  });

  it("switches layouts, hides the DON!! deck, and remembers both", async () => {
    const { container } = show();

    await openMenu("Preview");
    await userEvent.click(
      screen.getByRole("menuitemradio", { name: "Grid with counts" })
    );
    // The menu stays open for a second choice.
    await userEvent.click(
      screen.getByRole("menuitemcheckbox", { name: "Show DON!! cards" })
    );

    expect(art(container, "C1")).toBe(1);
    expect(screen.getByText(/^×45/)).toBeTruthy();
    expect(container.querySelector('[aria-label^="DON!! deck"]')).toBeNull();
    expect(document.cookie).toContain("optcg-deck-preview=grid.no-don");

    cleanup();
    const again = show();
    expect(art(again.container, "C1")).toBe(1);
  });

  it("starts on Front and turns every card over", async () => {
    const { container } = show();
    expect(
      screen.getByRole("radio", { name: "Front" }).getAttribute("aria-checked")
    ).toBe("true");

    await userEvent.click(screen.getByRole("radio", { name: "Back" }));
    for (const tile of container.querySelectorAll("[data-tile-art]")) {
      expect(tile.closest("[inert]")).not.toBeNull();
    }
  });

  it("says when the main deck is empty", () => {
    show({ cards: [] });
    expect(screen.getByText("No cards yet.")).toBeTruthy();
  });
});

describe("settings", () => {
  it("renames with Enter, trimmed", async () => {
    show();
    await pick("Rename");
    const input = screen.getByRole("textbox", { name: "Deck name" });
    await userEvent.clear(input);
    await userEvent.type(input, "  Blue Nami {Enter}");

    expect(api.apiPatch.mock.calls[0].slice(0, 2)).toEqual([
      "/api/decks/deck-1",
      { name: "Blue Nami" },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.refresh).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Deck renamed");
  });

  it("keeps a failed rename open with the reason and the typed name", async () => {
    api.apiPatch.mockRejectedValue(new ApiError("Too many requests.", 429));
    show();
    await pick("Rename");
    await userEvent.type(screen.getByRole("textbox"), "!{Enter}");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn't rename this deck. Too many requests."
    );
    expect(screen.getByRole("textbox")).toHaveProperty("value", "Red Zoro!");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("opens the copy after duplicating", async () => {
    show();
    await pick("Duplicate");

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith("/decks/deck-2")
    );
    expect(api.apiPost.mock.calls[0][0]).toBe("/api/decks/deck-1/duplicate");
  });

  it("saves a test order only when every slot is filled", async () => {
    show();
    await pick("Test Order");
    const save = () => screen.getByRole("button", { name: "Save" });
    const slots = screen.getAllByRole("combobox");
    expect(slots).toHaveLength(9);

    await userEvent.selectOptions(slots[0], "E1");
    expect(save()).toHaveProperty("disabled", true);
    for (const slot of slots.slice(1)) {
      await userEvent.selectOptions(slot, "E1");
    }
    await userEvent.click(save());

    expect(api.apiPatch.mock.calls[0][1]).toEqual({
      testOrder: { life: Array(4).fill("E1"), hand: Array(5).fill("E1") },
    });
  });

  it("explains a deck too small for a test order", async () => {
    show({ cards: [card("C1", 4)] });
    await pick("Test Order");

    expect(screen.getByText(/Add at least 9 cards/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toHaveProperty(
      "disabled",
      true
    );
  });

  it("copies the deck list that import reads", async () => {
    show({ cards: [card("E1", 2, "Event"), card("C1", 4)] });
    userEvent.setup(); // Gives jsdom a clipboard.
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await pick("Export");

    expect(write).toHaveBeenCalledWith(
      "// Deck: Red Zoro\n// Leader: L1 — Card L1\n\n1x L1\n4x C1\n2x E1"
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Deck list copied")
    );
  });

  it("deletes only after confirming, then goes to Your Decks", async () => {
    show();
    await pick("Delete");
    expect(api.apiDelete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(api.apiDelete).toHaveBeenCalledWith("/api/decks/deck-1");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/decks"));
  });

  it("keeps the delete dialog open when it fails", async () => {
    api.apiDelete.mockRejectedValue(new Error("offline"));
    show();
    await pick("Delete");
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn't delete this deck. Check your connection, then try again."
    );
    expect(router.replace).not.toHaveBeenCalled();
  });
});

it("falls back to the default layout for an unreadable cookie", () => {
  const defaults = { layout: "stacked", showDon: true };
  expect(parseDeckPreview(undefined)).toEqual(defaults);
  expect(parseDeckPreview("sideways.maybe")).toEqual(defaults);
});
