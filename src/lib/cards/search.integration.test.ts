import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  createTestPrisma,
  describeWithDatabase,
} from "@/test/database/harness";
import { NOT_BANNED_FILTER } from "./banned-cards";
import { CARD_EFFECTS } from "./card-effect-list";
import { getFacetVocabulary } from "./facet-vocabulary";
import {
  buildCardFilterClause,
  buildCardOrderBy,
  resolveCardWhereClause,
  type CardSearchParams,
} from "./search";

// Deliberately distinguish printed traits, referenced traits, tag groups, and
// null/zero counters. Expected IDs are worked examples, not a mock of Prisma.
const fixtures = [
  {
    id: "facet-ko",
    effectTags: ["trigger:on_play", "removal:ko"],
    traits: ["Supernovas"],
    effectTraits: ["Straw Hat Crew"],
    counter: 1000,
  },
  {
    id: "facet-bounce",
    effectTags: ["trigger:on_play", "removal:bounce"],
    traits: ["Navy"],
    effectTraits: ["Straw Hat Crew"],
    counter: 0,
  },
  {
    id: "facet-other-trigger",
    effectTags: ["trigger:when_attacking", "removal:ko"],
    traits: ["Straw Hat Crew"],
    effectTraits: ["Navy"],
    counter: 2000,
  },
  {
    id: "facet-null",
    effectTags: ["trigger:on_play"],
    traits: ["Supernovas"],
    effectTraits: ["Navy"],
    counter: null,
  },
];

describeWithDatabase("card facet search PostgreSQL integration", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await prisma.card.createMany({
      data: fixtures.map((fixture) => ({
        ...fixture,
        originSet: "FACET-TEST",
        name: fixture.id,
        color: ["Red"],
        type: "Character" as const,
        attribute: [],
        rarity: "Common",
        effectText: "",
        imageUrl: "https://example.test/card.png",
        blockNumber: 1,
      })),
    });
  });

  afterAll(async () => {
    await prisma?.card.deleteMany({
      where: { id: { in: fixtures.map(({ id }) => id) } },
    });
    await prisma?.$disconnect();
  });

  async function search(params: CardSearchParams) {
    const cards = await prisma.card.findMany({
      where: {
        ...buildCardFilterClause(params),
        id: { in: fixtures.map(({ id }) => id) },
      },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    return cards.map(({ id }) => id);
  }

  it("ORs tags within a group and ANDs groups", async () => {
    expect(await search({ effectTags: "removal:ko,removal:bounce" })).toEqual([
      "facet-bounce",
      "facet-ko",
      "facet-other-trigger",
    ]);
    expect(
      await search({ effectTags: "trigger:on_play,removal:ko,removal:bounce" })
    ).toEqual(["facet-bounce", "facet-ko"]);
  });

  it("filters referenced traits independently of printed traits", async () => {
    expect(await search({ effectTraits: "Straw Hat Crew" })).toEqual([
      "facet-bounce",
      "facet-ko",
    ]);
    expect(
      await search({ traits: "Supernovas", effectTraits: "Straw Hat Crew" })
    ).toEqual(["facet-ko"]);
  });

  it("excludes null counters for minimum, maximum-zero, and bounded ranges", async () => {
    expect(await search({ counterMin: "1" })).toEqual([
      "facet-ko",
      "facet-other-trigger",
    ]);
    expect(await search({ counterMax: "0" })).toEqual(["facet-bounce"]);
    expect(await search({ counterMin: "0", counterMax: "2000" })).toEqual([
      "facet-bounce",
      "facet-ko",
      "facet-other-trigger",
    ]);
  });

  it("combines all new filters with existing filters", async () => {
    expect(
      await search({
        effectTags: "trigger:on_play,removal:ko,trigger:unknown",
        effectTraits: "Straw Hat Crew",
        traits: "Supernovas",
        counterMin: "1000",
      })
    ).toEqual(["facet-ko"]);
  });
});

// Worked examples for the redesigned Cards page filters. Names, text and traits
// carry a made-up word so concurrent suites can't match the same search.
const base = {
  originSet: "SRCH-01",
  color: ["Red"],
  attribute: [],
  rarity: "Srch Rare",
  effectText: "",
  imageUrl: "",
  blockNumber: 1,
  type: "Character" as const,
  traits: [] as string[],
};
const searchFixtures = [
  {
    ...base,
    id: "SRCH-001",
    name: "Zebrawing",
    cost: 1,
    power: 2000,
    counter: 1000,
    effectTags: ["trigger:on_play"],
    effectText: "[On Play] Draw 1 card.",
  },
  {
    ...base,
    id: "SRCH-002",
    name: "Beta",
    cost: 3,
    power: 5000,
    counter: null,
    effectText: "Rest a ZEBRAWING ally.",
    effectTags: ["hand:draw"],
  },
  {
    ...base,
    id: "SRCH-003",
    name: "Alpha",
    cost: 3,
    power: 5000,
    counter: 2000,
    traits: ["The Zebrawing Crew"],
  },
  {
    ...base,
    id: "SRCH-004",
    name: "Gamma",
    type: "Event" as const,
    cost: 2,
    power: null,
    counter: null,
    triggerText: "Play [Zebrawing].",
  },
  {
    ...base,
    id: "SRCH-005",
    name: "Delta",
    type: "Leader" as const,
    cost: null,
    power: 5000,
    counter: null,
  },
  {
    ...base,
    id: "SRCH-006",
    name: "Alpha",
    cost: 5,
    power: 7000,
    counter: 1000,
    traits: ["Zebra"],
    banStatus: "BANNED" as const,
  },
];
const searchFixtureIds = searchFixtures.map(({ id }) => id);

describeWithDatabase("redesigned card search PostgreSQL integration", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await prisma.card.createMany({ data: searchFixtures });
    await prisma.cardSet.createMany({
      data: [
        ["SRCH-001", "SRCH-A"],
        ["SRCH-002", "SRCH-B"],
        ["SRCH-003", "SRCH-C"],
        ["SRCH-003", "SRCH-A"],
      ].map(([cardId, setLabel]) => ({
        cardId,
        setLabel,
        packId: setLabel,
        setName: setLabel,
      })),
    });
  });

  afterAll(async () => {
    await prisma?.card.deleteMany({ where: { id: { in: searchFixtureIds } } });
    await prisma?.$disconnect();
  });

  async function search(
    params: CardSearchParams,
    paging: { skip?: number; take?: number } = {}
  ) {
    const cards = await prisma.card.findMany({
      where: {
        AND: [
          await resolveCardWhereClause(prisma, params),
          { id: { in: searchFixtureIds } },
        ],
      },
      select: { id: true },
      orderBy: buildCardOrderBy(params.sort, params.order),
      ...paging,
    });
    return cards.map(({ id }) => id.slice(-1)).join("");
  }

  it("finds a word in the name, effect text, Trigger text or a trait", async () => {
    expect(await search({ q: "zebrawing" })).toBe("1234");
    expect(await search({ q: "ZEBRAWING", cost: "3" })).toBe("23");
    expect(await search({ q: "zebra" })).toBe("12346");
  });

  it("matches any set, including reprints, and any exact number", async () => {
    expect(await search({ set: "SRCH-A" })).toBe("13");
    expect(await search({ set: "SRCH-A,SRCH-B" })).toBe("123");
    expect(await search({ cost: "1,5" })).toBe("16");
    expect(await search({ power: "2000,7000" })).toBe("16");
    expect(await search({ power: "5000", cost: "3" })).toBe("23");
  });

  it("matches cards with no Counter, alone and with exact values", async () => {
    expect(await search({ counter: "none" })).toBe("245");
    expect(await search({ counter: "none,2000" })).toBe("2345");
    expect(await search({ counter: "1000,2000" })).toBe("136");
  });

  it("matches any picked effect, including cards with no effect", async () => {
    expect(await search({ effects: "on_play,draw" })).toBe("12");
    expect(await search({ effects: "no_effect" })).toBe("356");
    expect(await search({ effects: "no_effect,draw", cost: "3" })).toBe("23");
  });

  it("stacks sort rules and keeps cards without a value last", async () => {
    expect(await search({ sort: "cost:desc,name:asc" })).toBe("632415");
    expect(await search({ sort: "counter:asc,cost:desc" })).toBe("613245");
    expect(await search({ sort: "counter:desc,cost:desc" })).toBe("361245");
    expect(await search({ sort: "power", order: "desc" })).toBe("623514");
  });

  it("neither repeats nor skips cards between pages of tied values", async () => {
    const pages = await Promise.all(
      [0, 2, 4].map((skip) => search({ sort: "power:asc" }, { skip, take: 2 }))
    );
    expect(pages.join("")).toBe("123564");
  });

  it.each([
    [true, 6],
    [false, 5],
  ])(
    "totals match picking only that option, banned cards shown: %s",
    async (showBanned, rares) => {
      await prisma.$transaction(
        async (tx) => {
          const { counts } = await getFacetVocabulary(tx, { showBanned });
          const ban = showBanned ? undefined : NOT_BANNED_FILTER;
          const total = async (params: CardSearchParams) =>
            tx.card.count({ where: buildCardFilterClause({ ...params, ban }) });

          expect(counts.effects.map(({ label }) => label)).toEqual(
            CARD_EFFECTS.map(({ label }) => label)
          );
          for (const { value, count } of counts.effects) {
            expect([value, count]).toEqual([
              value,
              await total({ effects: value }),
            ]);
          }
          expect(counts.effects.at(-1)?.count).toBeGreaterThanOrEqual(2);

          const rarity = counts.rarities.find(
            ({ value }) => value === "Srch Rare"
          );
          expect(rarity?.count).toBe(rares);
          expect(await total({ rarity: "Srch Rare" })).toBe(rares);

          const trait = counts.traits.find(({ value }) => value === "Zebra");
          expect(trait?.count).toBe(showBanned ? 1 : undefined);
          expect(await total({ traits: "Zebra" })).toBe(showBanned ? 1 : 0);
        },
        { isolationLevel: "RepeatableRead", timeout: 20_000 }
      );
    }
  );
});
