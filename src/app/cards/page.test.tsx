import { beforeEach, describe, expect, it, vi } from "vitest";
import { CardBrowseRateLimitFallback } from "./rate-limit-fallback";

const headersMock = vi.fn();
const rateLimitMock = vi.fn();
const pageDataMock = vi.fn();

function CardsPageMock() {
  return null;
}

function SetBrowserMock() {
  return null;
}

vi.mock("next/headers", () => ({ headers: headersMock }));
vi.mock("@/lib/cards/public-rate-limit", () => ({
  checkPublicCardBrowseRateLimit: rateLimitMock,
}));
vi.mock("@/lib/cards/cards-page-data", () => ({
  getCardsPageData: pageDataMock,
}));
vi.mock("@/components/cards/cards-page/cards-page", () => ({
  CardsPage: CardsPageMock,
}));
vi.mock("@/components/cards/set-browser", () => ({
  SetBrowser: SetBrowserMock,
}));

const { default: CardsRoute } = await import("./page");
const { default: SetsPage } = await import("../sets/page");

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
    expect(pageDataMock).toHaveBeenCalledWith(searchParams);
    expect(result.type).toBe(CardsPageMock);
  });

  it("covers the public sets query with the same graceful state", async () => {
    rateLimitMock.mockResolvedValue({ limited: true, remaining: 0 });

    const result = await SetsPage();

    expect(result.type).toBe(CardBrowseRateLimitFallback);
    expect(result.type).not.toBe(SetBrowserMock);
  });
});
