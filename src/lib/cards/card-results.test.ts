import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import type { CardSearchResult } from "@/lib/validators/cards";
import { CARDS_PAGE_SIZE, createCardResultsStore } from "./card-results";

const apiGetMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiGet: apiGetMock,
}));

const cards = (from: number, count: number) =>
  Array.from(
    { length: count },
    (_, i) => ({ id: `C-${from + i}` }) as CardSearchResult
  );
const answer = (data: CardSearchResult[], total: number) => ({
  data,
  pagination: { total, page: 1, limit: CARDS_PAGE_SIZE, totalPages: 1 },
});

let store = createCardResultsStore();
const idsOf = (search: string) =>
  store
    .getAll()
    .get(search)
    ?.results?.cards.map(({ id }) => id);

beforeEach(() => {
  store = createCardResultsStore();
});
afterEach(() => apiGetMock.mockReset());

describe("card results", () => {
  it("adds page after page, up to the total", async () => {
    apiGetMock
      .mockResolvedValueOnce(answer(cards(0, 60), 70))
      .mockResolvedValueOnce(answer(cards(60, 10), 70));
    await store.load("set=all");
    await store.load("set=all");
    await store.load("set=all");

    expect(apiGetMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/cards?set=all&page=1&limit=60",
      "/api/cards?set=all&page=2&limit=60",
    ]);
    expect(idsOf("set=all")).toEqual(cards(0, 70).map(({ id }) => id));
  });

  it("continues from cards the server already rendered", async () => {
    apiGetMock.mockResolvedValue(answer(cards(60, 10), 70));
    await store.load("a", { cards: cards(0, 60), total: 70 });
    expect(apiGetMock.mock.calls[0][0]).toContain("page=2");
    expect(idsOf("a")).toHaveLength(70);
  });

  it("sends one request at a time", async () => {
    apiGetMock.mockResolvedValue(answer(cards(0, 60), 200));
    await Promise.all([store.load("a"), store.load("a")]);
    expect(apiGetMock).toHaveBeenCalledTimes(1);
  });

  it("shows a card once, and stops when a page brings nothing new", async () => {
    apiGetMock
      .mockResolvedValueOnce(answer(cards(0, 60), 130))
      .mockResolvedValueOnce(answer(cards(59, 60), 130))
      .mockResolvedValueOnce(answer(cards(59, 60), 130));
    await store.load("a");
    await store.load("a");
    expect(idsOf("a")).toHaveLength(119);
    await store.load("a");
    await store.load("a");
    expect(apiGetMock).toHaveBeenCalledTimes(3);
    expect(store.getAll().get("a")?.results?.total).toBe(119);
  });

  it("keeps loaded cards when the next ones fail, and tries again", async () => {
    apiGetMock
      .mockResolvedValueOnce(answer(cards(0, 60), 70))
      .mockRejectedValueOnce(new ApiError("slow down", 429))
      .mockResolvedValueOnce(answer(cards(60, 10), 70));
    await store.load("a");
    await store.load("a");
    expect(store.getAll().get("a")).toMatchObject({
      failure: "too-many-requests",
    });
    expect(idsOf("a")).toHaveLength(60);
    await store.load("a");
    expect(store.getAll().get("a")).toMatchObject({ failure: null });
    expect(idsOf("a")).toHaveLength(70);
  });

  it("forgets the oldest searches", async () => {
    apiGetMock.mockResolvedValue(answer(cards(0, 1), 1));
    for (let i = 0; i < 25; i++) await store.load(`s${i}`);
    expect(store.getAll().get("s0")).toBeUndefined();
    expect(store.getAll().get("s1")).toBeDefined();
  });
});
