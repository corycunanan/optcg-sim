import { beforeEach, describe, expect, it, vi } from "vitest";
import { CARD_SEARCH_SELECT } from "./card-select";

const findCards = vi.fn();
const countCards = vi.fn();
const findSets = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    card: { findMany: findCards, count: countCards },
    cardSet: { findMany: findSets },
  },
}));
vi.mock("@/lib/cards/latest-set", () => ({
  getLatestBoosterSet: async () => "OP-18",
}));

const { getCardsPageData } = await import("./cards-page-data");

beforeEach(() => {
  findCards.mockReset().mockResolvedValue([]);
  countCards.mockReset().mockResolvedValue(0);
  findSets.mockReset().mockResolvedValue([]);
});

describe("getCardsPageData", () => {
  it("opens on the latest booster set", async () => {
    const data = await getCardsPageData({}, true);
    expect(findCards).toHaveBeenCalledWith({
      where: { cardSets: { some: { setLabel: "OP-18" } } },
      orderBy: [{ id: "asc" }],
      take: 60,
      select: CARD_SEARCH_SELECT,
    });
    expect(Object.keys(data.initial)).toEqual(["set=OP-18"]);
  });

  it("reads the first two sections of By type, sorted", async () => {
    const data = await getCardsPageData(
      { display: "type", sort: "cost:desc" },
      true
    );
    expect(Object.keys(data.initial)).toEqual([
      "set=OP-18&type=Leader&sort=cost%3Adesc",
      "set=OP-18&type=Character&sort=cost%3Adesc",
    ]);
    expect(findCards).toHaveBeenLastCalledWith(
      expect.objectContaining({
        orderBy: [{ cost: { sort: "desc", nulls: "last" } }, { id: "asc" }],
      })
    );
  });

  it("reads the filters of an old link", async () => {
    await getCardsPageData({ costMin: "3", powerMax: "5000", page: "4" }, true);
    expect(countCards).toHaveBeenCalledWith({
      where: { cost: { gte: 3 }, power: { lte: 5000 } },
    });
  });

  it("leaves banned cards out unless they are shown", async () => {
    const data = await getCardsPageData({}, false);
    expect(countCards).toHaveBeenCalledWith({
      where: {
        cardSets: { some: { setLabel: "OP-18" } },
        banStatus: { in: ["LEGAL", "RESTRICTED"] },
      },
    });
    expect(data.showBanned).toBe(false);
  });

  it("still opens when the cards or sets can't be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    findCards.mockRejectedValue(new Error("down"));
    findSets.mockRejectedValue(new Error("down"));
    expect(await getCardsPageData({}, true)).toEqual({
      latestSet: "OP-18",
      showBanned: true,
      sets: [],
      initial: {},
    });
    log.mockRestore();
  });
});
