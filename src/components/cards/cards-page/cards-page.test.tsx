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
import { ApiError } from "@/lib/api-client";
import type { CardSearchResult } from "@/lib/validators/cards";

const apiGetMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiGet: apiGetMock,
}));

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
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(subscribe, () => window.location.search)
      ),
  };
});
vi.mock("@/components/cards/card-detail-modal", () => ({
  CardDetailModal: ({
    cardId,
    onClose,
  }: {
    cardId: string;
    onClose: () => void;
  }) => (
    <div role="dialog">
      {cardId}
      <button onClick={onClose}>Close</button>
    </div>
  ),
}));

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

beforeEach(() => {
  answers = {};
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
    if (url === "/api/cards/facets") return FACETS;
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
    ).toBe("Power1000");
    expect(screen.queryByText("Life")).toBeNull();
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
});
