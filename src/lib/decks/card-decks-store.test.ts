import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { createCardDecksStore } from "./card-decks-store";

const api = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiDelete: vi.fn(),
}));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  ...api,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const deck = (id: string, copies: number, totalCards = 10) => ({
  id,
  name: `Deck ${id}`,
  leader: { id: "L", name: "L", imageUrl: "/l.png" },
  colors: ["Red"],
  totalCards,
  copies,
  maxCopies: 4,
  canAdd: true,
  blockedMessage: null,
  updatedAt: "2026-01-01",
});

/** Saves wait here until a test answers them. */
let saves: { answer: (copies: number) => void; fail: (error: Error) => void }[];
let store = createCardDecksStore();
const copiesOf = (deckId: string) =>
  store.getOptions("C").decks?.find(({ id }) => id === deckId)?.copies;
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(async () => {
  vi.clearAllMocks();
  saves = [];
  const save = () =>
    new Promise((resolve, reject) =>
      saves.push({
        answer: (copies) => resolve({ data: { copies } }),
        fail: reject,
      })
    );
  api.apiPost.mockImplementation(save);
  api.apiDelete.mockImplementation(save);
  api.apiGet.mockResolvedValue({ data: [deck("a", 1), deck("b", 0)] });
  store = createCardDecksStore();
  await store.openMenu("C");
});

describe("changing copies", () => {
  it("counts quick presses at once and saves them one by one", async () => {
    store.changeCopies("C", "a", 1, "/art.png");
    store.changeCopies("C", "a", 1, "/art.png");
    store.changeCopies("C", "a", -1, null);
    expect(copiesOf("a")).toBe(2);
    expect(saves).toHaveLength(1);

    saves[0].answer(2);
    await settle();
    saves[1].answer(3);
    await settle();
    saves[2].answer(2);
    await settle();
    expect(api.apiPost).toHaveBeenCalledTimes(2);
    expect(api.apiPost.mock.calls[0].slice(0, 2)).toEqual([
      "/api/decks/a/cards/C",
      { selectedArtUrl: "/art.png" },
    ]);
    expect(api.apiDelete).toHaveBeenCalledTimes(1);
    expect(toast.success.mock.calls.map(([text]) => text)).toEqual([
      "Deck a now has 2 copies",
      "Deck a now has 3 copies",
      "Deck a now has 2 copies",
    ]);
    expect(new Set(toast.success.mock.calls.map(([, { id }]) => id)).size).toBe(
      1
    );
  });

  it("stops at the copy limit and at an empty deck", () => {
    for (let i = 0; i < 6; i++) store.changeCopies("C", "a", 1, null);
    expect(copiesOf("a")).toBe(4);
    store.changeCopies("C", "b", -1, null);
    expect(copiesOf("b")).toBe(0);
  });

  it("puts the number back when saving fails, and says why", async () => {
    store.changeCopies("C", "a", 1, null);
    store.changeCopies("C", "a", 1, null);
    saves[0].answer(2);
    await settle();
    api.apiGet.mockResolvedValue({ data: [deck("b", 0), deck("a", 2)] });
    saves[1].fail(new ApiError("This deck already has 50 cards.", 422));
    await settle();
    expect(copiesOf("a")).toBe(2);
    expect(toast.error).toHaveBeenCalledWith(
      "Couldn't update Deck a.",
      expect.objectContaining({
        description: "This deck already has 50 cards.",
      })
    );
    // The open menu keeps its order.
    expect(store.getOptions("C").decks?.map(({ id }) => id)).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("holdings", () => {
  it("asks once per card, a hundred at a time", async () => {
    api.apiGet.mockClear();
    api.apiGet.mockResolvedValue({
      data: [{ cardId: "X1", decks: [{ id: "a", name: "A", copies: 1 }] }],
    });
    const ids = Array.from({ length: 130 }, (_, i) => `X${i}`);
    await store.loadHoldings(ids);
    await store.loadHoldings(ids);
    expect(api.apiGet).toHaveBeenCalledTimes(2);
    expect(store.getHoldings("X1")).toHaveLength(1);
    expect(store.getHoldings("X2")).toHaveLength(0);

    store.forgetHoldings();
    await store.loadHoldings(["X1"]);
    expect(api.apiGet).toHaveBeenCalledTimes(3);
  });

  it("follows a press, also against an older answer", async () => {
    let answer: (value: unknown) => void = () => {};
    api.apiGet.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const loading = store.loadHoldings(["C"]);
    store.changeCopies("C", "b", 1, null);
    answer({ data: [] });
    await loading;
    expect(store.getHoldings("C")).toEqual([
      { id: "b", name: "Deck b", copies: 1 },
    ]);
  });

  it("asks again after a failure", async () => {
    api.apiGet.mockRejectedValueOnce(new Error("offline"));
    await store.loadHoldings(["C"]);
    await store.loadHoldings(["C"]);
    expect(api.apiGet).toHaveBeenCalledTimes(3);
  });

  it("ignores an older answer about which decks hold a card", async () => {
    const answers: ((copies: number) => void)[] = [];
    api.apiGet.mockImplementation(
      () =>
        new Promise((resolve) =>
          answers.push((copies) =>
            resolve({
              data: [{ cardId: "D", decks: [{ id: "a", name: "A", copies }] }],
            })
          )
        )
    );
    void store.loadHoldings(["D"]);
    store.forgetHoldings();
    void store.loadHoldings(["D"]);

    answers[1](3);
    await settle();
    answers[0](1);
    await settle();

    expect(store.getHoldings("D")).toMatchObject([{ copies: 3 }]);
  });
});
