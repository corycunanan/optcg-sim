import { beforeEach, describe, expect, it, vi } from "vitest";
import { CardBrowseRateLimitFallback } from "./rate-limit-fallback";

const headersMock = vi.fn();
const rateLimitMock = vi.fn();
const pageDataMock = vi.fn();

function CardsPageMock() {
  return null;
}

vi.mock("next/headers", () => ({
  headers: headersMock,
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/lib/cards/public-rate-limit", () => ({
  checkPublicCardBrowseRateLimit: rateLimitMock,
}));
vi.mock("@/lib/cards/cards-page-data", () => ({
  getCardsPageData: pageDataMock,
}));
vi.mock("@/components/cards/cards-page/cards-page", () => ({
  CardsPage: CardsPageMock,
}));

const { default: CardsRoute } = await import("./page");

beforeEach(() => {
  headersMock.mockReset();
  rateLimitMock.mockReset();
  pageDataMock.mockReset();

  headersMock.mockResolvedValue(new Headers());
  rateLimitMock.mockResolvedValue({ limited: false, remaining: 59 });
  pageDataMock.mockResolvedValue({ latestSet: "", sets: [], initial: null });
});

describe("public card browse rate limiting", () => {
  it("renders a graceful state without querying cards when limited", async () => {
    rateLimitMock.mockResolvedValue({ limited: true, remaining: 0 });

    const result = await CardsRoute({
      searchParams: Promise.resolve({ q: "luffy" }),
    });

    expect(pageDataMock).not.toHaveBeenCalled();
    expect(result.type).toBe(CardBrowseRateLimitFallback);
  });

  it("preserves normal card browsing after an allowed check", async () => {
    const searchParams = { q: "luffy", page: "2" };

    const result = await CardsRoute({
      searchParams: Promise.resolve(searchParams),
    });

    expect(rateLimitMock).toHaveBeenCalledWith(expect.any(Headers));
    expect(pageDataMock).toHaveBeenCalledWith(searchParams, false);
    expect(result.type).toBe(CardsPageMock);
  });
});

describe("old set links", () => {
  it("sends the sets page and single-set links to Cards", async () => {
    const { default: config } = await import("../../../next.config");

    expect(await config.redirects?.()).toEqual([
      { source: "/sets", destination: "/cards", permanent: true },
      { source: "/sets/:set", destination: "/cards?set=:set", permanent: true },
    ]);
  });
});
