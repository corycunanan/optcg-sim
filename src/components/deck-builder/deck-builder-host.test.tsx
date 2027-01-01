// @vitest-environment jsdom

import { useSyncExternalStore } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
  editDeckAddress,
  newDeckAddress,
  openDeckBuilder,
} from "@/lib/deck-builder/builder-address";
import { DeckBuilderHost } from "./deck-builder-host";
import { DeckNavigationGuardProvider } from "./deck-navigation-guard";

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  info: vi.fn(),
  error: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { info: mocks.info, error: mocks.error, success: vi.fn() },
}));
vi.mock("next/navigation", () => {
  const listen = (changed: () => void) => {
    addEventListener("popstate", changed);
    addEventListener("address", changed);
    return () => {
      removeEventListener("popstate", changed);
      removeEventListener("address", changed);
    };
  };
  return {
    useRouter: () => mocks.router,
    usePathname: () => useSyncExternalStore(listen, () => location.pathname),
    useSearchParams: () =>
      new URLSearchParams(useSyncExternalStore(listen, () => location.search)),
  };
});

const card = (id: string, name: string, color: string, over: object = {}) => ({
  id,
  name,
  color: [color],
  type: "Character",
  cost: 1,
  power: 1000,
  counter: null,
  life: null,
  imageUrl: `/${id}.png`,
  banStatus: "LEGAL",
  blockNumber: 1,
  traits: [],
  attribute: [],
  effectText: "",
  triggerText: null,
  rarity: "C",
  originSet: "OP-01",
  effectSchema: null,
  effectTags: [],
  effectTraits: [],
  artVariants: [],
  ...over,
});
const leaderCard = { type: "Leader", cost: null, life: 5 };
const ZORO = card("OP01-001", "Zoro", "Red", leaderCard);
const LAW = card("OP01-002", "Law", "Blue", leaderCard);
const NAMI = card("OP01-016", "Nami", "Red", {
  artVariants: [{ id: "nami-alt", label: "Alternate", imageUrl: "/alt.png" }],
});
const IZO = card("OP01-003", "Izo", "Blue");
const LUFFY = card("OP01-024", "Luffy", "Red", { cost: 2 });

const savedDeck = {
  id: "deck-1",
  name: "Red Zoro",
  format: null,
  leaderId: ZORO.id,
  leaderArtUrl: null,
  sleeveUrl: null,
  donArtUrl: null,
  donBackUrl: null,
  testOrder: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  leader: ZORO,
  cards: [
    { cardId: NAMI.id, quantity: 3, selectedArtUrl: null, card: NAMI },
    { cardId: IZO.id, quantity: 2, selectedArtUrl: null, card: IZO },
  ],
};

type Reply = { status?: number; body: unknown };
let replies: Record<string, Reply>;
let sent: { method: string; path: string; body: Record<string, unknown> }[];
const user = userEvent.setup({ pointerEventsCheck: 0 });

// The host loads the dialog on demand; that must not race the first test.
beforeAll(() => import("./deck-builder-dialog"));

beforeEach(() => {
  sent = [];
  replies = {
    "GET /api/cards/leaders": { body: { data: [ZORO, LAW] } },
    "GET /api/cards/pool": {
      body: {
        data: [NAMI, LUFFY],
        pagination: { total: 2, page: 1, limit: 40, totalPages: 1 },
      },
    },
    "GET /api/sets": { body: { data: [] } },
    "GET /api/cards/OP01-003": { body: { data: { ...IZO, cardSets: [] } } },
    "GET /api/decks/deck-1": { body: { data: savedDeck } },
    "POST /api/decks": { status: 201, body: { data: { id: "deck-9" } } },
    "PATCH /api/decks/deck-1": { body: { data: { id: "deck-1" } } },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const { pathname } = new URL(input, "http://localhost");
      const method = init?.method ?? "GET";
      if (method !== "GET") {
        sent.push({
          method,
          path: pathname,
          body: JSON.parse(String(init?.body)),
        });
      }
      const reply = replies[`${method} ${pathname}`];
      return new Response(JSON.stringify(reply?.body ?? { error: "Missing" }), {
        status: reply ? (reply.status ?? 200) : 404,
        headers: { "Content-Type": "application/json" },
      });
    })
  );
  for (const method of ["pushState", "replaceState"] as const) {
    const original = History.prototype[method];
    vi.spyOn(history, method).mockImplementation((...args) => {
      original.apply(history, args);
      dispatchEvent(new Event("address"));
    });
  }
  sessionStorage.clear();
  localStorage.clear();
  history.pushState(null, "", "/decks");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Object.values(mocks.router).forEach((mock) => mock.mockReset());
  mocks.info.mockReset();
  mocks.error.mockReset();
});

async function open(address: string) {
  render(
    <DeckNavigationGuardProvider>
      <DeckBuilderHost />
    </DeckNavigationGuardProvider>
  );
  openDeckBuilder(address);
  await screen.findByRole("dialog", { name: "Deck builder" });
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const save = () => button("Save");
const art = async (name: string, where = "Find cards") =>
  within(await screen.findByRole("region", { name: where })).findByRole(
    "button",
    { name: new RegExp(`^${name}, `) }
  );
/** By its title: under a prompt the dialog has no accessible name. */
const isOpen = () => screen.queryByText("Deck builder") !== null;

it("builds a new deck, saves it and keeps the builder open at its address", async () => {
  await open(newDeckAddress());
  expect(save().getAttribute("aria-disabled")).toBe("true");
  await user.click(await screen.findByRole("button", { name: /^Zoro, / }));
  for (let i = 0; i < 6; i++) await user.click(await art("Nami"));
  await user.click(save());

  await waitFor(() =>
    expect(location.pathname).toBe(editDeckAddress("deck-9"))
  );
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toMatchObject({
    name: "Untitled Deck",
    leaderId: ZORO.id,
    cards: [{ cardId: NAMI.id, quantity: 4, selectedArtUrl: null }],
  });
  expect(isOpen()).toBe(true);
  expect(save()).toHaveProperty("disabled", true);
  expect(button("Discard")).toHaveProperty("disabled", true);

  await user.click(button("Close"));
  await waitFor(() => expect(isOpen()).toBe(false));
  expect(location.pathname).toBe("/decks");
  expect(mocks.router.refresh).toHaveBeenCalledTimes(1);
});

it("removes what a new Leader can't use and says how much", async () => {
  await open(editDeckAddress("deck-1"));
  await user.click(
    (await screen.findAllByRole("button", { name: /^Change Leader/ }))[0]
  );
  expect(
    await screen.findByRole("button", { name: /^Zoro, current Leader/ })
  ).toBeTruthy();
  await user.click(button(/^Law, /));
  expect(mocks.info.mock.calls[0][0]).toBe("Removed 3 cards Law can't use.");
  expect(await screen.findByText("2/50 cards")).toBeTruthy();

  await user.click(button("Discard"));
  await waitFor(() => expect(isOpen()).toBe(false));
  expect(sent).toEqual([]);
  expect(sessionStorage).toHaveLength(0);
});

it("marks cards that break a rule", async () => {
  await open(editDeckAddress("deck-1"));
  const izo = await art("Izo", "Your deck");
  expect(izo.getAttribute("aria-label")).toContain("breaks a deck rule");
  const nami = await art("Nami", "Your deck");
  expect(nami.getAttribute("aria-label")).not.toContain("breaks");
});

it("asks before closing with unsaved changes, and can save on the way out", async () => {
  await open(editDeckAddress("deck-1"));
  await user.click(await art("Luffy"));
  await user.keyboard("{Escape}");
  let ask = await screen.findByRole("alertdialog");
  expect(ask.textContent).toContain(
    "“Red Zoro” has changes you haven’t saved."
  );
  await user.click(within(ask).getByRole("button", { name: "Keep editing" }));
  expect(isOpen()).toBe(true);

  replies["PATCH /api/decks/deck-1"] = { status: 500, body: { error: "Down" } };
  await user.click(button("Close"));
  ask = await screen.findByRole("alertdialog");
  await user.click(within(ask).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mocks.error.mock.calls[0]?.[0]).toBe("Save failed: Down")
  );
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(isOpen()).toBe(true);

  replies["PATCH /api/decks/deck-1"] = { body: { data: { id: "deck-1" } } };
  await user.click(button("Close"));
  ask = await screen.findByRole("alertdialog");
  await user.click(within(ask).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(isOpen()).toBe(false));
  expect(location.pathname).toBe("/decks");
});

it("offers to sign in again and keeps the changes", async () => {
  replies["PATCH /api/decks/deck-1"] = { status: 401, body: { error: "No" } };
  await open(editDeckAddress("deck-1"));
  await user.click(await art("Luffy"));
  await user.click(save());
  await waitFor(() => expect(mocks.error).toHaveBeenCalled());
  const [message, { action }] = mocks.error.mock.calls[0];
  expect(message).toBe("Sign in again to save. Your changes are still here.");
  action.onClick();
  expect(mocks.router.push).toHaveBeenCalledWith(
    `/login?callbackUrl=${encodeURIComponent(editDeckAddress("deck-1"))}`
  );
  expect(sessionStorage).toHaveLength(1);
});

it("recovers a new deck started from a card, but only as that deck", async () => {
  const address = newDeckAddress({ cardId: IZO.id });
  await open(address);
  await user.click(await screen.findByRole("button", { name: /^Law, / }));
  await user.click(await art("Luffy"));
  expect(await screen.findByText("2/50 cards")).toBeTruthy();
  dispatchEvent(new Event("pagehide"));
  cleanup();

  history.pushState(null, "", "/decks");
  await open(newDeckAddress());
  expect(await screen.findByLabelText("Search Leaders")).toBeTruthy();
  expect(mocks.info).not.toHaveBeenCalled();
  cleanup();

  history.pushState(null, "", "/decks");
  await open(address);
  expect(await screen.findByText("2/50 cards")).toBeTruthy();
  expect(
    screen.getAllByRole("button", { name: /^Change Leader, now Law/ })
  ).toHaveLength(2);
  await user.click(save());
  await waitFor(() => expect(sent).toHaveLength(1));
  await waitFor(() => expect(sessionStorage).toHaveLength(0));
});

it("asks before replacing a deck that changed somewhere else", async () => {
  await open(editDeckAddress("deck-1"));
  await user.click(await art("Luffy"));
  replies["PATCH /api/decks/deck-1"] = { status: 409, body: { error: "No" } };
  await user.click(save());
  let ask = await screen.findByRole("alertdialog");
  expect(ask.textContent).toContain("“Red Zoro” was changed somewhere else");
  expect(sent[0].body.baseUpdatedAt).toBe(savedDeck.updatedAt);
  await user.click(within(ask).getByRole("button", { name: "Keep editing" }));
  await waitFor(() => expect(save()).toHaveProperty("disabled", false));
  expect(sent).toHaveLength(1);
  expect(mocks.error).not.toHaveBeenCalled();

  await user.click(save());
  ask = await screen.findByRole("alertdialog");
  const updatedAt = "2026-01-03T00:00:00.000Z";
  replies["PATCH /api/decks/deck-1"] = {
    body: { data: { id: "deck-1", updatedAt } },
  };
  await user.click(within(ask).getByRole("button", { name: "Save anyway" }));
  await waitFor(() => expect(save()).toHaveProperty("disabled", true));
  expect(sent[2].body).not.toHaveProperty("baseUpdatedAt");

  await user.click(await art("Luffy"));
  await user.click(save());
  await waitFor(() => expect(sent).toHaveLength(4));
  expect(sent[3].body.baseUpdatedAt).toBe(updatedAt);
});

it("returns the focus to what opened the builder and the import", async () => {
  render(<button>New deck</button>);
  button("New deck").focus();
  await open(editDeckAddress("deck-1"));
  await art("Nami", "Your deck");
  await user.click(button("Import deck list"));
  await screen.findByRole("dialog", { name: "Import Deck" });
  await user.keyboard("{Escape}");
  await waitFor(() =>
    expect(document.activeElement).toBe(button("Import deck list"))
  );
  await user.click(button("Close"));
  await waitFor(() =>
    expect(document.activeElement?.textContent).toBe("New deck")
  );
});

it("leaves out a waiting card that the picked Leader can't use", async () => {
  await open(newDeckAddress({ cardId: IZO.id, deckName: "Blue" }));
  await user.click(await screen.findByRole("button", { name: /^Zoro, / }));
  expect(mocks.info.mock.calls[0][0]).toBe(
    "Izo was left out. Zoro can't use it."
  );
  expect(screen.getByLabelText("Deck name")).toHaveProperty("value", "Blue");
  expect(await screen.findByText("No cards yet.")).toBeTruthy();
});

it("imports a list over the deck's cards", async () => {
  replies["POST /api/decks/import"] = {
    body: {
      data: {
        leader: null,
        cards: [{ cardId: LUFFY.id, quantity: 6, card: LUFFY }],
        errors: [{ line: 2, raw: "4x X", error: "No card ID found" }],
        totalLines: 2,
      },
    },
  };
  await open(editDeckAddress("deck-1"));
  await art("Nami", "Your deck");
  await user.click(button("Import deck list"));
  const dialog = await screen.findByRole("dialog", { name: "Import Deck" });
  expect(dialog.textContent).toContain(
    "Importing replaces the cards in this deck."
  );
  const box = within(dialog).getByLabelText("Deck list");
  fireEvent.change(box, { target: { value: "6x OP01-024\n4x X" } });
  await user.click(within(dialog).getByRole("button", { name: "Parse" }));
  const go = await within(dialog).findByRole("button", { name: "Import" });
  expect(dialog.textContent).toContain("Line 2: No card ID found");
  expect(dialog.textContent).toContain(
    "Luffy (OP01-024): importing 4 of 6 copies (copy limit 4)"
  );
  expect(dialog.textContent).toContain("4 cards from 1 unique");
  await user.click(go);
  expect(await screen.findByText("4/50 cards")).toBeTruthy();
  expect(
    screen.queryByRole("region", { name: "Characters, 4" })
  ).not.toBeNull();
});

it("offers art on the left for what the deck column shows", async () => {
  await open(editDeckAddress("deck-1"));
  await art("Nami", "Your deck");
  await user.click(screen.getByRole("radio", { name: "DON!!" }));
  const choices = screen.getByRole("region", { name: "Choose art" });
  const first = within(choices).getByRole("button", { name: "Default" });
  expect(first.getAttribute("aria-pressed")).toBe("true");
  await user.click(first.nextElementSibling!);
  await user.click(save());
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].body.donArtUrl).toEqual(expect.any(String));
  expect(sent[0].body.sleeveUrl).toBeNull();
});

it("says when a deck doesn't load, and tries again", async () => {
  delete replies["GET /api/decks/deck-1"];
  await open(editDeckAddress("deck-1"));
  expect(await screen.findByText("Couldn’t load that deck.")).toBeTruthy();
  replies["GET /api/decks/deck-1"] = { body: { data: savedDeck } };
  await user.click(button("Try again"));
  expect(await art("Nami", "Your deck")).toBeTruthy();
});
