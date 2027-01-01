import type { Prisma, PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
  CardPoolResponseSchema,
  LeaderListResponseSchema,
} from "@/lib/validators/decks";
import {
  createTestPrisma,
  describeWithDatabase,
  getTestDatabaseUrl,
} from "@/test/database/harness";

vi.mock("@/auth", () => ({ auth: async () => null }));
const limiter = vi.hoisted(() => ({ limited: false }));
vi.mock("@/lib/rate-limit", () => ({
  searchLimiter: {
    check: async () => ({ limited: limiter.limited, remaining: 1 }),
  },
}));

const CARDS: Partial<Prisma.CardCreateManyInput>[] = [
  { id: "CP-L1", type: "Leader", color: ["Red", "Blue"] },
  {
    id: "CP-L2",
    type: "Leader",
    effectSchema: {
      rule_modifications: [
        {
          rule_type: "DECK_RESTRICTION",
          restriction: "CANNOT_INCLUDE",
          filter: { cost_min: 5 },
        },
      ],
    },
  },
  { id: "CP-L3", type: "Leader", banStatus: "BANNED" },
  {
    id: "CP-R1",
    cost: 3,
    effectSchema: { effects: [{ id: "e" }], rule_modifications: [] },
  },
  { id: "CP-R2", cost: 6 },
  { id: "CP-R3", cost: 1, type: "Event" },
  { id: "CP-R4", cost: 1, banStatus: "BANNED" },
  { id: "CP-B1", cost: 2, color: ["Blue"] },
  { id: "CP-G1", cost: 1, color: ["Green"] },
];

describeWithDatabase("card pool PostgreSQL integration", () => {
  let db: PrismaClient;
  let appDb: PrismaClient;
  let pool: typeof import("./pool/route");
  let leaders: typeof import("./leaders/route");

  beforeAll(async () => {
    const testUrl = getTestDatabaseUrl();
    process.env.DATABASE_URL = testUrl;
    process.env.DIRECT_DATABASE_URL = testUrl;
    db = createTestPrisma();
    ({ prisma: appDb } = await import("@/lib/db"));
    pool = await import("./pool/route");
    leaders = await import("./leaders/route");
    await db.card.createMany({
      data: CARDS.map((card) => ({
        originSet: "CP-TEST",
        name: card.id!,
        color: ["Red"],
        type: "Character" as const,
        attribute: [],
        traits: [],
        rarity: "Common",
        effectText: "Pool test text",
        imageUrl: `https://example.test/${card.id}.png`,
        blockNumber: 1,
        ...card,
      })) as Prisma.CardCreateManyInput[],
    });
    await db.cardSet.createMany({
      data: CARDS.map((card) => ({
        cardId: card.id!,
        setLabel: "CP-TEST",
        setName: "Pool test",
        packId: "CP",
        isOrigin: true,
      })),
    });
    await db.artVariant.create({
      data: {
        cardId: "CP-R1",
        variantId: "CP-R1_p1",
        label: "Alternate",
        rarity: "Common",
        set: "CP-TEST",
        imageUrl: "https://example.test/CP-R1_p1.png",
      },
    });
  });

  beforeEach(() => {
    limiter.limited = false;
  });

  afterAll(async () => {
    await db?.card.deleteMany({ where: { originSet: "CP-TEST" } });
    await db?.$disconnect();
    await appDb?.$disconnect();
  });

  const get = (query: string) =>
    pool.GET(
      new NextRequest(`http://localhost/api/cards/pool?set=CP-TEST&${query}`)
    );
  const search = async (query: string) =>
    CardPoolResponseSchema.parse(await (await get(query)).json());
  const ids = async (query: string) =>
    (await search(query)).data.map((card) => card.id);

  it("lists what the Leader can use, cheapest first, without banned cards", async () => {
    expect(await ids("leader=CP-L1")).toEqual([
      "CP-R3",
      "CP-B1",
      "CP-R1",
      "CP-R2",
    ]);
  });

  it("includes banned cards and Leaders when asked", async () => {
    expect(await ids("leader=CP-L1&cost=1&showBanned=1")).toEqual([
      "CP-R3",
      "CP-R4",
    ]);
    const response = await leaders.GET(
      new NextRequest("http://localhost/api/cards/leaders?showBanned=1")
    );
    const { data } = LeaderListResponseSchema.parse(await response.json());
    expect(data.map((card) => card.id)).toContain("CP-L3");
  });

  it("applies the Leader's own deck rules to rows and count", async () => {
    const { data, pagination } = await search("leader=CP-L2&limit=1");
    expect(data.map((card) => card.id)).toEqual(["CP-R3"]);
    expect(pagination).toMatchObject({ total: 2, totalPages: 2 });
  });

  it("filters by type, color and cost, and ignores colors the Leader lacks", async () => {
    expect(await ids("leader=CP-L1&type=Event")).toEqual(["CP-R3"]);
    expect(await ids("leader=CP-L1&color=Blue,Green")).toEqual(["CP-B1"]);
    expect(await ids("leader=CP-L1&cost=3,6")).toEqual(["CP-R1", "CP-R2"]);
    expect(await ids("leader=CP-L1&q=CP-B1")).toEqual(["CP-B1"]);
  });

  it("returns art, and only the deck rules of a card's effects", async () => {
    const card = (await search("leader=CP-L1&cost=3")).data[0];
    expect(card.artVariants).toMatchObject([{ label: "Alternate" }]);
    expect(card.effectSchema).toBeNull();
  });

  it("refuses bad requests", async () => {
    expect((await get("leader=CP-R1")).status).toBe(404);
    expect((await get("")).status).toBe(400);
    limiter.limited = true;
    expect((await get("leader=CP-L1")).status).toBe(429);
  });

  it("lists every Leader that isn't banned", async () => {
    const response = await leaders.GET(
      new NextRequest("http://localhost/api/cards/leaders")
    );
    expect(response.headers.get("Cache-Control")).toContain("max-age=300");
    const { data } = LeaderListResponseSchema.parse(await response.json());
    expect(
      data.filter((card) => card.originSet === "CP-TEST").map((card) => card.id)
    ).toEqual(["CP-L1", "CP-L2"]);
    limiter.limited = true;
    expect(
      (await leaders.GET(new NextRequest("http://localhost/api/cards/leaders")))
        .status
    ).toBe(429);
  });
});
