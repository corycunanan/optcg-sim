// @vitest-environment jsdom

import { useSyncExternalStore } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setShowBanned } from "@/hooks/use-show-banned";
import { ApiError } from "@/lib/api-client";
import { newDeckAddress } from "@/lib/deck-builder/builder-address";
import type { CardSearchResult } from "@/lib/validators/cards";

const apiGetMock = vi.hoisted(() => vi.fn());
const apiPostMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiGet: apiGetMock,
  apiPost: apiPostMock,
}));

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));

/** Next follows the browser's history, and so does this stand-in. */
vi.mock("next/navigation", () => {
  const listeners = new Set<() => void>();
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = (...args) => {
      original(...args);
      listeners.forEach((listener) => listener());
    };
  }
  window.addEventListener("popstate", () =>
    listeners.forEach((listener) => listener())
  );
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    useRouter: () => router,
    usePathname: () =>
      useSyncExternalStore(subscribe, () => window.location.pathname),
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(subscribe, () => window.location.search)
      ),
  };
});
const session = vi.hoisted(() => ({ status: "unauthenticated" }));
vi.mock("next-auth/react", () => ({ useSession: () => session }));

const { CardsPage } = await import("./cards-page");

const card = (id: string): CardSearchResult => ({
  id,
  name: `Name ${id}`,
  color: ["Red"],
  type: "Character",
  cost: 1,
  power: 1000,
  counter: 1000,
  life: null,
  traits: [],
  attribute: [],
  effectText: "",
  triggerText: null,
  effectTags: [],
  effectTraits: [],
  imageUrl: `/${id}.png`,
  banStatus: "LEGAL",
  artVariants: [],
});
const FACETS = {
  data: {
    counts: {
      traits: [{ value: "Navy", label: "Navy", count: 1200 }],
      effects: [{ value: "draw", label: "Draw", count: 5 }],
      rarities: [{ value: "Rare", label: "Rare", count: 7 }],
    },
  },
};

/** Each test searches its own word, as results outlive a test. */
let answers: Record<string, { ids: string[]; total?: number } | Error>;
let markers: (() => void)[];
let decks: object[];
let heldIn: Record<string, object[]>;

beforeEach(() => {
  setShowBanned(true);
  answers = {};
  decks = [];
  heldIn = {};
  session.status = "unauthenticated";
  markers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: object[]) => void) {
        markers.push(() => callback([{ isIntersecting: true }]));
      }
      observe() {}
      disconnect() {}
    }
  );
  apiGetMock.mockImplementation(async (url: string) => {
    if (url.startsWith("/api/cards/facets")) return FACETS;
    if (url.endsWith("/decks")) return { data: decks };
    if (url.startsWith("/api/decks/holdings")) {
      return {
        data: Object.entries(heldIn).map(([cardId, decks]) => ({
          cardId,
          decks,
        })),
      };
    }
    const params = new URLSearchParams(url.split("?")[1]);
    const page = params.get("page");
    params.delete("limit");
    if (page === "1") params.delete("page");
    const found =
      answers[params.toString().replaceAll("%2C", ",").replaceAll("%3A", ":")];
    if (!found) throw new Error(`Unexpected ${url}`);
    if (found instanceof Error) throw found;
    return {
      data: found.ids.map(card),
      pagination: { total: found.total ?? found.ids.length },
    };
  });
});
afterEach(() => {
  cleanup();
  apiGetMock.mockReset();
  apiPostMock.mockReset();
  vi.unstubAllGlobals();
});

const SETS = ["OP-17", "OP-18"].map((setLabel) => ({
  setLabel,
  setName: setLabel,
}));
function open(search: string, ids: string[] | null, total = ids?.length ?? 0) {
  window.history.replaceState(null, "", `/cards${search && `?${search}`}`);
  const key = search.replaceAll(",", "%2C") || "set=OP-18";
  return render(
    <CardsPage
      latestSet="OP-18"
      showBanned
      sets={SETS}
      initial={ids ? { [key]: { cards: ids.map(card), total } } : {}}
    />
  );
}
const shown = () =>
  screen
    .queryAllByRole("button", { name: /^Name / })
    .map((tile) => tile.getAttribute("aria-label")?.split(", ")[1]);

describe("CardsPage", () => {
  it("follows the banned cards setting, also when it changes", async () => {
    answers = {
      "set=all&q=ban": { ids: ["OP01-001", "OP01-002"] },
      "set=all&q=ban&ban=LEGAL,RESTRICTED": { ids: ["OP01-001"] },
    };
    setShowBanned(false);
    open("set=all&q=ban", null);
    await waitFor(() => expect(shown()).toEqual(["OP01-001"]));
    expect(apiGetMock.mock.calls.map(([url]) => url)).toContain(
      "/api/cards/facets"
    );
    expect(window.location.search).not.toContain("ban=");

    act(() => setShowBanned(true));
    await waitFor(() => expect(shown()).toEqual(["OP01-001", "OP01-002"]));
    expect(apiGetMock.mock.calls.map(([url]) => url)).toContain(
      "/api/cards/facets?showBanned=1"
    );
  });

  it("filters from the first visit, keeps the set, and goes back", async () => {
    const user = userEvent.setup();
    open("", ["A-1", "A-2"]);
    expect(screen.getByRole("button", { name: "Sets: OP-18" })).toBeTruthy();

    answers["set=OP-18&color=Red"] = { ids: ["A-2"] };
    await user.click(screen.getByRole("button", { name: "Color" }));
    await user.keyboard("{Enter}{Escape}");
    await waitFor(() => expect(shown()).toEqual(["A-2"]));
    expect(window.location.search).toBe("?set=OP-18&color=Red");
    expect(screen.getAllByRole("button", { name: "Clear all" })).toHaveLength(
      1
    );

    act(() => window.history.back());
    await waitFor(() => expect(shown()).toEqual(["A-1", "A-2"]));
  });

  it("starts a new search at the top, and Back where it was left", async () => {
    const user = userEvent.setup();
    const { container } = open("set=all&q=scroll", ["S-1"]);
    const area = container.querySelector("header")?.parentElement;
    if (!area) throw new Error("No scroll area");
    fireEvent.scroll(area, { target: { scrollTop: 700 } });

    answers["set=all&q=scroll&color=Red"] = { ids: ["S-2"] };
    await user.click(screen.getByRole("button", { name: "Color" }));
    await user.keyboard("{Enter}{Escape}");
    await waitFor(() => expect(shown()).toEqual(["S-2"]));
    expect(area.scrollTop).toBe(0);

    act(() => window.history.back());
    await waitFor(() => expect(shown()).toEqual(["S-1"]));
    expect(area.scrollTop).toBe(700);
  });

  it("picks from the sidebar and clears every filter, not the search", async () => {
    const user = userEvent.setup();
    open("set=all&q=sidebar&color=Red", ["B-1"]);
    answers["set=all&q=sidebar&color=Red&traits=Navy"] = { ids: ["B-2"] };
    await user.click(await screen.findByRole("option", { name: /Navy/ }));
    await waitFor(() => expect(shown()).toEqual(["B-2"]));

    answers["set=all&q=sidebar"] = { ids: ["B-3"] };
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    await waitFor(() => expect(shown()).toEqual(["B-3"]));
  });

  it("explains a filter that is off", async () => {
    open("set=all&type=Event&q=reason", ["C-1"]);
    const power = screen.getByRole("button", { name: "Power" });
    expect(power.getAttribute("aria-disabled")).toBe("true");
    act(() => power.focus());
    expect((await screen.findByRole("tooltip")).textContent).toBe(
      "Events have no power"
    );
  });

  it("loads more near the end, and offers a retry when that fails", async () => {
    const user = userEvent.setup();
    const first = Array.from({ length: 60 }, (_, i) => `D-${i}`);
    open("set=all&q=more", first, 61);
    answers["set=all&q=more&page=2"] = new Error("offline");
    act(() => markers.at(-1)?.());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Couldn't load more cards.");
    expect(shown()).toHaveLength(60);

    answers["set=all&q=more&page=2"] = { ids: ["D-60"], total: 61 };
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(shown()).toHaveLength(61));
    expect(screen.getByText("That's every card that matches.")).toBeTruthy();
  });

  it("says why nothing matches and offers the ways out", async () => {
    open("set=OP-17&q=zoro&color=Red,Blue", []);
    expect(
      screen.getByText("Nothing matches “zoro” with the 2 filters you picked.")
    ).toBeTruthy();
    for (const name of ["Clear search", "Clear all filters", "Search all sets"])
      expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  it("asks for the cards itself when the server couldn't, and reports a limit", async () => {
    const user = userEvent.setup();
    answers["set=all&q=limit"] = new ApiError("limited", 429);
    open("set=all&q=limit", null);
    await screen.findByText(/^Too many searches at once/);
    answers["set=all&q=limit"] = { ids: ["E-1"] };
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(shown()).toEqual(["E-1"]));
  });

  it("keeps the open card in the address", async () => {
    const user = userEvent.setup();
    open("set=all&q=dialog", ["F-1", "F-2"]);
    await user.click(screen.getByRole("button", { name: "Name F-1, F-1" }));
    expect(window.location.search).toBe("?set=all&q=dialog&card=F-1");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("dialog").textContent).toContain("F-2");
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(window.location.search).toBe("?set=all&q=dialog");
  });

  it("sorts by several rules, reordered from the keyboard", async () => {
    const user = userEvent.setup();
    open("set=all&q=sort", ["G-1"]);
    const sorted = (rules: string) => {
      const search = `set=all&q=sort&sort=${rules}`;
      answers[search] = { ids: ["G-1"] };
      return () => expect(window.location.search).toBe(`?${search}`);
    };
    const one = sorted("id:asc");
    const two = sorted("id:asc,cost:asc");
    const swapped = sorted("cost:asc,id:asc");
    const left = sorted("cost:asc");

    await user.click(screen.getByRole("button", { name: "Sort" }));
    await user.click(screen.getByRole("button", { name: "Add sort" }));
    await waitFor(one);
    await user.click(screen.getByRole("button", { name: "Add sort" }));
    await waitFor(two);

    act(() => screen.getByRole("button", { name: /^Move Cost/ }).focus());
    await user.keyboard("{ArrowUp}");
    await waitFor(swapped);
    expect(screen.getByText("Cost is now rule 1 of 2")).toBeTruthy();
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(
      /^Move Cost/
    );

    await user.click(screen.getByRole("button", { name: "Remove Set number" }));
    await waitFor(left);
    await user.click(screen.getByRole("button", { name: "Delete sort" }));
    await waitFor(() => expect(window.location.search).toBe("?set=all&q=sort"));
  });

  it("loads By type from the top down, and skips a folded section", async () => {
    const user = userEvent.setup();
    const search = (type: string) => `set=all&q=types&type=${type}`;
    answers[search("Leader")] = { ids: [] };
    answers[search("Character")] = {
      ids: Array.from({ length: 60 }, (_, i) => `H-${i}`),
      total: 90,
    };
    answers[search("Event")] = { ids: ["I-1"] };
    answers[search("Stage")] = { ids: [] };
    open("set=all&q=types&display=type", null);

    const characters = await screen.findByRole("button", {
      name: /^Characters ?90/,
    });
    expect(screen.queryByRole("button", { name: /^Leaders/ })).toBeNull();
    await user.click(characters);
    expect(shown()).toEqual([]);
    act(() => markers.at(-1)?.());
    await screen.findByRole("button", { name: /^Events ?1/ });
    act(() => markers.at(-1)?.());
    await screen.findByText("That's every card that matches.");
    expect(shown()).toEqual(["I-1"]);

    await user.click(characters);
    expect(shown()).toHaveLength(61);
    expect(screen.queryByText("That's every card that matches.")).toBeNull();
  });

  it("shows a list row's facts and opens it from anywhere", async () => {
    const user = userEvent.setup();
    open("set=all&q=list", ["J-1"]);
    await user.click(screen.getByRole("radio", { name: "List" }));
    expect(window.location.search).toBe("?set=all&q=list&display=list");
    await user.click(screen.getByText("(J-1)"));
    expect(screen.getByRole("dialog").textContent).toContain("J-1");
    expect(
      screen.getByText("Power", { selector: "span" }).parentElement?.textContent
    ).toBe("Power1,000");
    expect(screen.queryByText("Life")).toBeNull();
  });

  it("returns the focus to the card whose dialog closes", async () => {
    const user = userEvent.setup();
    open("set=all&q=focus", ["P-1", "P-2"]);
    const tile = screen.getByRole("button", { name: "Name P-2, P-2" });
    tile.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(tile));
  });

  it("keeps a picked art on the tile and in the list", async () => {
    const user = userEvent.setup();
    const twoArts = {
      ...card("K-1"),
      artVariants: [{ id: "p1", label: "Parallel", imageUrl: "/K-1_p1.png" }],
    };
    window.history.replaceState(null, "", "/cards?set=all&q=arts");
    const { container } = render(
      <CardsPage
        latestSet="OP-18"
        showBanned
        sets={SETS}
        initial={{ "set=all&q=arts": { cards: [twoArts], total: 1 } }}
      />
    );
    const art = () =>
      container.querySelector("[data-tile-art] img")?.getAttribute("src");
    await user.click(screen.getByRole("button", { name: /^Art 1\/2/ }));
    await user.click(screen.getByRole("menuitemradio", { name: "Parallel" }));
    expect(art()).toBe("/K-1_p1.png");

    await user.click(screen.getByRole("radio", { name: "List" }));
    expect(art()).toBe("/K-1_p1.png");
    await user.click(screen.getByRole("button", { name: /^Art 2\/2/ }));
    await user.click(screen.getByRole("menuitemradio", { name: "Original" }));
    expect(art()).toBe("/K-1.png");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the open card, and finds others with its effect", async () => {
    const user = userEvent.setup();
    const banned = {
      ...card("L-1"),
      banStatus: "BANNED" as const,
      effectText: "[On Play] Draw 1 card.",
      effectTags: ["trigger:on_play", "hand:draw"],
    };
    window.history.replaceState(null, "", "/cards?set=all&q=effect&card=L-1");
    render(
      <CardsPage
        latestSet="OP-18"
        showBanned
        sets={SETS}
        initial={{ "set=all&q=effect": { cards: [banned], total: 1 } }}
      />
    );
    const dialog = screen.getByRole("dialog", { name: "Name L-1" });
    expect(within(dialog).getByText("Banned")).toBeTruthy();
    answers["set=all&effects=draw"] = { ids: ["L-2"] };
    await user.click(within(dialog).getByRole("button", { name: "Draw" }));
    await waitFor(() => expect(shown()).toEqual(["L-2"]));
    expect(window.location.search).toBe("?set=all&effects=draw");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks a signed-out visitor to sign in, and brings them back", async () => {
    const user = userEvent.setup();
    open("set=all&q=signin&color=Red", ["M-1"]);
    await user.click(screen.getByRole("button", { name: /^Add Name M-1/ }));
    expect(
      screen.getByRole("link", { name: "Sign in" }).getAttribute("href")
    ).toBe(
      `/login?callbackUrl=${encodeURIComponent("/cards?set=all&q=signin&color=Red")}`
    );
  });

  it("names the decks that hold a card, and adds a copy", async () => {
    const user = userEvent.setup();
    session.status = "authenticated";
    heldIn = { "N-1": [{ id: "d1", name: "Red Zoro", copies: 1 }] };
    decks = [
      {
        id: "d1",
        name: "Red Zoro",
        leader: { id: "L", name: "L", imageUrl: "/l.png" },
        colors: ["Red"],
        totalCards: 49,
        copies: 1,
        maxCopies: 4,
        canAdd: true,
        blockedMessage: null,
        updatedAt: "",
      },
    ];
    apiPostMock.mockResolvedValue({ data: { copies: 2 } });
    open("set=all&q=held", ["N-1", "N-2"]);
    await user.click(await screen.findByRole("button", { name: /^Red Zoro/ }));
    const deck = await screen.findByRole("group", {
      name: "Red Zoro, 1 copy",
    });
    const plus = within(deck).getByRole("button", { name: "Add one copy" });
    await user.click(plus);
    expect(deck.getAttribute("aria-label")).toBe("Red Zoro, 2 copies");
    // 50 cards: no room for another, but the focus stays.
    expect(plus.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(plus);
    await user.click(plus);
    expect(apiPostMock).toHaveBeenCalledTimes(1);
  });

  it("opens the builder over the page, which stays as it is", async () => {
    const user = userEvent.setup();
    session.status = "authenticated";
    open("set=all&q=builder", ["O-1"]);
    await user.click(screen.getByRole("button", { name: /^Add Name O-1/ }));
    await user.keyboard("Rush");
    await user.click(
      await screen.findByRole("button", { name: "Create “Rush”" })
    );
    const { pathname, search } = window.location;
    expect(pathname + search).toBe(
      newDeckAddress({ cardId: "O-1", deckName: "Rush" })
    );
    expect(shown()).toEqual(["O-1"]);
  });

  it("starts a Leader's own deck at once", async () => {
    const user = userEvent.setup();
    session.status = "authenticated";
    const leader = { ...card("P-1"), type: "Leader" as const };
    window.history.replaceState(null, "", "/cards?set=all&q=leader");
    render(
      <CardsPage
        latestSet="OP-18"
        showBanned
        sets={SETS}
        initial={{ "set=all&q=leader": { cards: [leader], total: 1 } }}
      />
    );
    apiPostMock.mockResolvedValue({ data: { id: "new" } });
    await user.click(screen.getByRole("button", { name: /^Add Name P-1/ }));
    await user.keyboard("{Enter}");
    expect(apiPostMock.mock.calls[0].slice(0, 2)).toEqual([
      "/api/decks",
      { name: "Untitled Deck", leaderId: "P-1", leaderArtUrl: null },
    ]);
  });
});
