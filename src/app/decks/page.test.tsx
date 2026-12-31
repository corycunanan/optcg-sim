// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const authMock = vi.fn();
const listMock = vi.fn();

vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("@/lib/decks/summaries", () => ({ listDeckSummaries: listMock }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

const DecksPage = (await import("./page")).default;

const READY = {
  id: "deck-1",
  name: "Red Zoro",
  leaderImageUrl: "/leader.png",
  leaderColors: ["Red"],
  // A dual-color card in the deck must not add a badge.
  colors: ["Red", "Green"],
  previewCards: [{ cardId: "A", name: "A", imageUrl: "/a.png", quantity: 4 }],
  totalCards: 50,
  problems: [],
};
const DRAFT = {
  ...READY,
  id: "deck-2",
  name: "Draft",
  totalCards: 38,
  problems: [{ id: "deck-size", parts: [{ text: "Add 12 more cards." }] }],
};

beforeEach(() => {
  authMock.mockResolvedValue({ user: { id: "user-1" } });
  listMock.mockResolvedValue([READY, DRAFT]);
});
afterEach(cleanup);

it("puts New deck first and links every tile to its deck page", async () => {
  render(await DecksPage());

  expect(listMock).toHaveBeenCalledWith("user-1");
  expect(
    screen.getByRole("heading", { level: 1, name: "Your Decks" })
  ).toBeTruthy();
  expect(screen.getByText("2").textContent).toBe("2 decks");
  expect(
    screen
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")])
  ).toEqual([
    ["New deck", "/decks/new"],
    ["Red Zoro", "/decks/deck-1"],
    ["Draft", "/decks/deck-2"],
  ]);
});

it("shows the Leader's colors and whether the deck is ready", async () => {
  render(await DecksPage());
  const tile = within(screen.getAllByRole("listitem")[1]);

  expect(tile.getByText("Red")).toBeTruthy();
  expect(tile.queryByText("Green")).toBeNull();
  expect(tile.getByText("Ready")).toBeTruthy();
});

it("lists a deck's problems from a button outside the tile's link", async () => {
  render(await DecksPage());
  const badge = screen.getByRole("button", { name: /38\/50 cards/ });

  expect(badge.closest("a")).toBeNull();
  await userEvent.click(badge);
  expect(screen.getByText("Add 12 more cards.")).toBeTruthy();
});

it("says so when there are no decks, with New deck alone", async () => {
  listMock.mockResolvedValue([]);
  render(await DecksPage());

  expect(screen.getByText("You have no decks yet.")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
});

it("sends signed-out visitors to sign in", async () => {
  authMock.mockResolvedValue(null);

  await expect(DecksPage()).rejects.toThrow("redirect:/login");
});
