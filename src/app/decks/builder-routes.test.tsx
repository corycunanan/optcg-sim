import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  redirect: vi.fn((address: string) => {
    throw new Error(`redirect ${address}`);
  }),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("./page", () => ({ default: function DecksPage() {} }));
vi.mock("./[id]/page", () => ({ default: function DeckPage() {} }));

import EditDeckPage from "./[id]/edit/page";
import NewDeckPage from "./new/page";

beforeEach(() => mocks.auth.mockResolvedValue(null));

it("comes back to a new deck, waiting card included, after signing in", async () => {
  await expect(
    NewDeckPage({ searchParams: Promise.resolve({ card: "OP01-016" }) })
  ).rejects.toThrow(
    "redirect /login?callbackUrl=%2Fdecks%2Fnew%3Fcard%3DOP01-016"
  );
});

it("comes back to the deck being edited after signing in", async () => {
  await expect(
    EditDeckPage({ params: Promise.resolve({ id: "deck-1" }) })
  ).rejects.toThrow("redirect /login?callbackUrl=%2Fdecks%2Fdeck-1%2Fedit");
});

it("shows the page that belongs behind the builder", async () => {
  mocks.auth.mockResolvedValue({ user: { id: "user-1" } });
  const newDeck = await NewDeckPage({ searchParams: Promise.resolve({}) });
  const params = Promise.resolve({ id: "deck-1" });
  const editDeck = await EditDeckPage({ params });
  expect(newDeck.type.name).toBe("DecksPage");
  expect(editDeck.type.name).toBe("DeckPage");
  expect(editDeck.props.params).toBe(params);
});
