import type { Prisma, PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { deckProblemText } from "@/lib/deck-builder/deck-problems";
import {
  DeckCardChangeResponseSchema,
  DeckHoldingsResponseSchema,
  DecksForCardResponseSchema,
  DeckSummaryListResponseSchema,
} from "@/lib/validators/decks";
import {
  createTestPrisma,
  describeWithDatabase,
  getTestDatabaseUrl,
} from "@/test/database/harness";

const session = vi.hoisted(() => ({ userId: null as string | null }));
const limiter = vi.hoisted(() => ({ limited: false }));

vi.mock("@/auth", () => ({
  auth: async () => (session.userId ? { user: { id: session.userId } } : null),
}));
vi.mock("@/lib/rate-limit", () => {
  const check = async () => ({ limited: limiter.limited, remaining: 1 });
  return {
    apiLimiter: { check },
    deckCardLimiter: { check },
    searchLimiter: { check },
  };
});

const OWNER = "deck-data-owner";
const OTHER = "deck-data-other";
const ART = "https://example.test/dd-red-1-alt.png";
const image = (id: string) => `https://example.test/${id}.png`;

const CARDS: Partial<Prisma.CardCreateManyInput>[] = [
  { id: "DD-L1", type: "Leader", cost: null },
  { id: "DD-L2", type: "Leader", cost: null, color: ["Blue"] },
  { id: "DD-RED-1", cost: 1 },
  { id: "DD-RED-2", cost: 7 },
  { id: "DD-RED-3", cost: 3 },
  { id: "DD-RED-4", cost: null },
  { id: "DD-RED-5", cost: 9 },
  { id: "DD-BLUE-1", cost: 2, color: ["Blue"] },
  { id: "DD-BAN", cost: 1, banStatus: "BANNED" },
  {
    id: "DD-ANY",
    cost: 1,
    effectSchema: {
      rule_modifications: [
        { rule_type: "COPY_LIMIT_OVERRIDE", limit: "UNLIMITED" },
      ],
    },
  },
];

type DeckRowInput = [cardId: string, quantity: number, art?: string];

describeWithDatabase("deck data PostgreSQL integration", () => {
  let db: PrismaClient;
  let appDb: PrismaClient;
  let copies: typeof import("./[id]/cards/[cardId]/route");
  let duplicate: typeof import("./[id]/duplicate/route");
  let holdings: typeof import("./holdings/route");
  let list: typeof import("./route");
  let forCard: typeof import("../cards/[id]/decks/route");

  beforeAll(async () => {
    const testUrl = getTestDatabaseUrl();
    process.env.DATABASE_URL = testUrl;
    process.env.DIRECT_DATABASE_URL = testUrl;
    db = createTestPrisma();
    ({ prisma: appDb } = await import("@/lib/db"));
    copies = await import("./[id]/cards/[cardId]/route");
    duplicate = await import("./[id]/duplicate/route");
    holdings = await import("./holdings/route");
    list = await import("./route");
    forCard = await import("../cards/[id]/decks/route");

    await db.user.createMany({
      data: [OWNER, OTHER].map((id) => ({ id, email: `${id}@example.test` })),
    });
    await db.card.createMany({
      data: CARDS.map((card) => ({
        originSet: "DD-TEST",
        name: card.id!,
        color: ["Red"],
        type: "Character" as const,
        attribute: [],
        traits: [],
        rarity: "Common",
        effectText: "Some rules text",
        imageUrl: image(card.id!),
        blockNumber: 1,
        ...card,
      })) as Prisma.CardCreateManyInput[],
    });
    await db.artVariant.create({
      data: {
        cardId: "DD-RED-1",
        variantId: "DD-RED-1_p1",
        label: "Alternate",
        rarity: "Common",
        set: "DD-TEST",
        imageUrl: ART,
      },
    });
  });

  beforeEach(async () => {
    session.userId = OWNER;
    limiter.limited = false;
    await db.deck.deleteMany({ where: { userId: { in: [OWNER, OTHER] } } });
  });

  afterAll(async () => {
    await db?.user.deleteMany({ where: { id: { in: [OWNER, OTHER] } } });
    await db?.card.deleteMany({ where: { originSet: "DD-TEST" } });
    await db?.$disconnect();
    await appDb?.$disconnect();
  });

  function makeDeck(
    name: string,
    rows: DeckRowInput[],
    data: Partial<Prisma.DeckUncheckedCreateInput> = {}
  ) {
    return db.deck.create({
      data: {
        name,
        userId: OWNER,
        leaderId: "DD-L1",
        updatedAt: new Date("2026-01-01T00:00:00Z"),
        ...data,
        cards: {
          create: rows.map(([cardId, quantity, selectedArtUrl]) => ({
            cardId,
            quantity,
            selectedArtUrl,
          })),
        },
      },
    });
  }

  const context = <T>(params: T) => ({ params: Promise.resolve(params) });
  const add = (
    id: string,
    cardId: string,
    body: unknown = {},
    headers: Record<string, string> = {}
  ) =>
    copies.POST(
      new NextRequest("http://localhost/x", {
        method: "POST",
        body: JSON.stringify(body),
        headers,
      }),
      context({ id, cardId })
    );
  const remove = (id: string, cardId: string) =>
    copies.DELETE(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      context({ id, cardId })
    );
  const rowsOf = async (deckId: string) =>
    (
      await db.deckCard.findMany({
        where: { deckId },
        orderBy: { cardId: "asc" },
      })
    ).map((row) => [row.cardId, row.quantity, row.selectedArtUrl]);

  it("adds and removes one copy without touching the rest of the deck", async () => {
    const deck = await makeDeck("Deck", [
      ["DD-RED-1", 2, ART],
      ["DD-RED-2", 1],
    ]);

    const added = await add(deck.id, "DD-RED-2");
    expect(added.status).toBe(200);
    const { data } = DeckCardChangeResponseSchema.parse(await added.json());
    expect(data).toMatchObject({ copies: 2, totalCards: 4 });
    expect(new Date(data.updatedAt) > deck.updatedAt).toBe(true);
    expect(await rowsOf(deck.id)).toEqual([
      ["DD-RED-1", 2, ART],
      ["DD-RED-2", 2, null],
    ]);

    await remove(deck.id, "DD-RED-2");
    const last = await remove(deck.id, "DD-RED-2");
    expect(
      DeckCardChangeResponseSchema.parse(await last.json()).data
    ).toMatchObject({ copies: 0, totalCards: 2 });
    expect(await rowsOf(deck.id)).toEqual([["DD-RED-1", 2, ART]]);
    expect((await remove(deck.id, "DD-RED-2")).status).toBe(404);
  });

  it("saves the art showing for a new card and keeps the deck's art after that", async () => {
    const deck = await makeDeck("Deck", []);

    await add(deck.id, "DD-RED-1", { selectedArtUrl: ART });
    await add(deck.id, "DD-RED-1", { selectedArtUrl: image("DD-RED-1") });
    await add(deck.id, "DD-RED-2", { selectedArtUrl: image("DD-RED-2") });
    expect(await rowsOf(deck.id)).toEqual([
      ["DD-RED-1", 2, ART],
      ["DD-RED-2", 1, null],
    ]);

    const foreign = await add(deck.id, "DD-RED-3", { selectedArtUrl: ART });
    expect(foreign.status).toBe(400);
  });

  it("counts every quick add and stops exactly at the limits", async () => {
    const deck = await makeDeck("Deck", [["DD-ANY", 44]]);

    const four = await Promise.all(
      Array.from({ length: 6 }, () => add(deck.id, "DD-RED-1"))
    );
    expect(four.map((res) => res.status).sort()).toEqual([
      200, 200, 200, 200, 422, 422,
    ]);
    const fifty = await Promise.all(
      Array.from({ length: 4 }, () => add(deck.id, "DD-ANY"))
    );
    expect(fifty.map((res) => res.status).sort()).toEqual([200, 200, 422, 422]);
    expect(await rowsOf(deck.id)).toEqual([
      ["DD-ANY", 46, null],
      ["DD-RED-1", 4, null],
    ]);
  });

  it("says why an add is refused and leaves the deck as it was", async () => {
    const deck = await makeDeck("Deck", [["DD-RED-1", 4]]);

    const refused = await add(deck.id, "DD-BLUE-1");
    expect(refused.status).toBe(422);
    expect(await refused.json()).toEqual({
      error: "DD-BLUE-1 doesn't share a color with DD-L1.",
      code: "COLOR",
    });
    const after = await db.deck.findUniqueOrThrow({ where: { id: deck.id } });
    expect(after.updatedAt).toEqual(deck.updatedAt);
  });

  it("takes banned cards only with the setting on", async () => {
    const deck = await makeDeck("Deck", []);
    const Cookie = "optcg-show-banned=1";
    const decksFor = async (headers = {}) => {
      const response = await forCard.GET(
        new NextRequest("http://localhost/x", { headers }),
        context({ id: "DD-BAN" })
      );
      return DecksForCardResponseSchema.parse(await response.json()).data;
    };

    expect(await (await add(deck.id, "DD-BAN")).json()).toMatchObject({
      code: "BANNED",
    });
    expect(await decksFor()).toEqual([]);

    expect((await add(deck.id, "DD-BAN", {}, { Cookie })).status).toBe(200);
    expect(await decksFor({ Cookie })).toMatchObject([
      { name: "Deck", copies: 1, canAdd: true },
    ]);
  });

  it("clears a test order only when a removal takes a card it deals", async () => {
    const testOrder = { life: ["DD-RED-1"], hand: ["DD-RED-1"] };
    const deck = await makeDeck("Deck", [["DD-RED-1", 3]], { testOrder });
    const saved = async () =>
      (await db.deck.findUniqueOrThrow({ where: { id: deck.id } })).testOrder;

    await add(deck.id, "DD-RED-2");
    await remove(deck.id, "DD-RED-1");
    expect(await saved()).toEqual(testOrder);
    await remove(deck.id, "DD-RED-1");
    expect(await saved()).toBeNull();
  });

  it("keeps decks private to their owner and limits requests", async () => {
    const deck = await makeDeck("Theirs", [["DD-RED-1", 1]], { userId: OTHER });
    const duplicateIt = () =>
      duplicate.POST(
        new NextRequest("http://localhost/x", { method: "POST" }),
        context({ id: deck.id })
      );

    expect((await add(deck.id, "DD-RED-1")).status).toBe(404);
    expect((await remove(deck.id, "DD-RED-1")).status).toBe(404);
    expect((await duplicateIt()).status).toBe(404);

    limiter.limited = true;
    expect((await add(deck.id, "DD-RED-1")).status).toBe(429);
    expect((await remove(deck.id, "DD-RED-1")).status).toBe(429);
    expect((await duplicateIt()).status).toBe(429);

    session.userId = null;
    expect((await add(deck.id, "DD-RED-1")).status).toBe(401);
    expect(await rowsOf(deck.id)).toEqual([["DD-RED-1", 1, null]]);
  });

  it("lists the decks that can take a card, last edited first", async () => {
    const day = (n: number) => new Date(Date.UTC(2026, 0, n));
    await makeDeck("Has room", [["DD-RED-2", 1]], { updatedAt: day(1) });
    await makeDeck("At the limit", [["DD-RED-1", 4]], { updatedAt: day(3) });
    await makeDeck("Full without it", [["DD-ANY", 50]], { updatedAt: day(4) });
    await makeDeck("Blue", [["DD-RED-1", 1]], {
      leaderId: "DD-L2",
      updatedAt: day(5),
    });
    await makeDeck("Theirs", [], { userId: OTHER, updatedAt: day(6) });
    await makeDeck("Holds two", [["DD-RED-1", 2]], { updatedAt: day(2) });

    const get = (id: string) =>
      forCard.GET(new NextRequest("http://localhost/x"), context({ id }));
    const { data } = DecksForCardResponseSchema.parse(
      await (await get("DD-RED-1")).json()
    );
    expect(
      data.map((deck) => [deck.name, deck.copies, deck.totalCards, deck.canAdd])
    ).toEqual([
      ["Full without it", 0, 50, false],
      ["At the limit", 4, 4, false],
      ["Holds two", 2, 2, true],
      ["Has room", 0, 1, true],
    ]);
    expect(data.map((deck) => deck.maxCopies)).toEqual([4, 4, 4, 4]);
    expect(data[1].blockedMessage).toBe(
      "This deck already has 4 copies of DD-RED-1."
    );
    expect(data[0]).toMatchObject({
      leader: { id: "DD-L1", name: "DD-L1", imageUrl: image("DD-L1") },
      colors: ["Red"],
    });

    expect(await (await get("DD-L1")).json()).toEqual({ data: [] });
    expect((await get("DD-NOPE")).status).toBe(404);
  });

  it("says which of your decks hold each card on a page", async () => {
    const a = await makeDeck("A", [
      ["DD-RED-1", 2],
      ["DD-RED-2", 1],
    ]);
    await makeDeck("Theirs", [["DD-RED-1", 4]], { userId: OTHER });

    const get = (query: string) =>
      holdings.GET(new NextRequest(`http://localhost/x?${query}`));
    const { data } = DeckHoldingsResponseSchema.parse(
      await (await get("cardIds=DD-RED-3,DD-RED-1")).json()
    );
    expect(data).toEqual([
      { cardId: "DD-RED-1", decks: [{ id: a.id, name: "A", copies: 2 }] },
    ]);
    expect((await get("")).status).toBe(400);
  });

  it("loads the read-only deck page for its owner only", async () => {
    const { getDeckPage } = await import("@/lib/decks/deck-page");
    const deck = await makeDeck(
      "Deck",
      [
        ["DD-RED-2", 2],
        ["DD-RED-1", 3, ART],
        ["DD-RED-3", 1],
      ],
      { testOrder: { life: ["DD-RED-1"], hand: ["DD-RED-1"] } }
    );
    const theirs = await makeDeck("Theirs", [], { userId: OTHER });

    const page = await getDeckPage(OWNER, deck.id);
    expect(page?.leader).toMatchObject({
      cardId: "DD-L1",
      imageUrl: image("DD-L1"),
    });
    expect(
      page?.cards.map((card) => [card.cardId, card.quantity, card.imageUrl])
    ).toEqual([
      ["DD-RED-1", 3, ART],
      ["DD-RED-3", 1, image("DD-RED-3")],
      ["DD-RED-2", 2, image("DD-RED-2")],
    ]);
    expect(page?.totalCards).toBe(6);
    expect(page?.problems.map(deckProblemText)).toEqual(["Add 44 more cards."]);
    expect(page?.testOrder).toEqual({ life: ["DD-RED-1"], hand: ["DD-RED-1"] });

    expect(await getDeckPage(OWNER, theirs.id)).toBeNull();
    expect(await getDeckPage(OWNER, "nope")).toBeNull();
  });

  it("lists decks with preview cards, legality and problems", async () => {
    await makeDeck("Draft", [
      ["DD-RED-1", 5, ART],
      ["DD-RED-2", 2],
      ["DD-RED-3", 2],
      ["DD-RED-4", 2],
      ["DD-RED-5", 1],
    ]);
    await makeDeck("Legal", [["DD-ANY", 50]], {
      updatedAt: new Date("2026-02-01T00:00:00Z"),
    });

    const body = await (await list.GET()).json();
    const { data } = DeckSummaryListResponseSchema.parse(body);
    expect(data.map((deck) => [deck.name, deck.isLegal])).toEqual([
      ["Legal", true],
      ["Draft", false],
    ]);
    expect(data[0]).toMatchObject({ totalCards: 50, problems: [] });
    expect(data[0].previewCards).toHaveLength(1);
    expect(
      data[1].previewCards.map((card) => [card.cardId, card.imageUrl])
    ).toEqual([
      ["DD-RED-1", ART],
      ["DD-RED-2", image("DD-RED-2")],
      ["DD-RED-3", image("DD-RED-3")],
      ["DD-RED-4", image("DD-RED-4")],
    ]);
    expect(data[1].problems.map(deckProblemText)).toEqual([
      "Add 38 more cards.",
      "Too many copies (limit 4): DD-RED-1 (5).",
    ]);
    expect(JSON.stringify(body)).not.toMatch(/Some rules text|effectSchema/);
  });

  it("duplicates everything about a deck under a new name", async () => {
    const custom = {
      leaderArtUrl: "leader-art",
      sleeveUrl: "sleeve",
      donArtUrl: "don",
      donBackUrl: "don-back",
      testOrder: { life: ["DD-RED-1"], hand: [] },
    };
    const deck = await makeDeck(
      "Mine",
      [
        ["DD-RED-1", 3, ART],
        ["DD-RED-2", 1],
      ],
      custom
    );

    const res = await duplicate.POST(
      new NextRequest("http://localhost/x", { method: "POST" }),
      context({ id: deck.id })
    );
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as {
      data: { id: string; name: string };
    };
    expect(data.name).toBe("Mine copy");
    expect(data.id).not.toBe(deck.id);
    expect(
      await db.deck.findUniqueOrThrow({ where: { id: data.id } })
    ).toMatchObject({ ...custom, userId: OWNER, leaderId: "DD-L1" });
    expect(await rowsOf(data.id)).toEqual(await rowsOf(deck.id));
  });
});
