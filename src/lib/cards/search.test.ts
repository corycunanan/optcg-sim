import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  buildCardFilterClause,
  buildCardOrderBy,
  resolveCardWhereClause,
} from "./search";

const queryRawMock = vi.fn();
const prisma = {
  $queryRaw: queryRawMock,
} as unknown as Pick<PrismaClient, "$queryRaw">;

describe("resolveCardWhereClause", () => {
  it("does not search text for an empty query", async () => {
    queryRawMock.mockReset();
    expect(await resolveCardWhereClause(prisma, { q: "  " })).toEqual({});
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it("rejects a 1-2 character substring query", async () => {
    await expect(resolveCardWhereClause(prisma, { q: "lu" })).rejects.toThrow(
      RangeError
    );
  });

  it("matches a trimmed query against name, effect, Trigger and traits", async () => {
    queryRawMock.mockResolvedValueOnce([{ value: "Straw Hat Crew" }]);
    const contains = { contains: "straw", mode: "insensitive" };

    expect(
      await resolveCardWhereClause(prisma, { q: " straw ", cost: "1" })
    ).toEqual({
      cost: { in: [1] },
      OR: [
        { name: contains },
        { effectText: contains },
        { triggerText: contains },
        { traits: { hasSome: ["Straw Hat Crew"] } },
      ],
    });
  });

  it("leaves traits out when none contain the query", async () => {
    queryRawMock.mockResolvedValueOnce([]);
    const where = await resolveCardWhereClause(prisma, { q: "luf" });
    expect(where.OR).toHaveLength(3);
  });
});

describe("buildCardOrderBy", () => {
  it("orders by card ID when nothing usable is asked for", () => {
    expect(buildCardOrderBy()).toEqual([{ id: "asc" }]);
    expect(buildCardOrderBy("bogus,cost:sideways,name:asc:x")).toEqual([
      { id: "asc" },
    ]);
    expect(buildCardOrderBy(undefined, "desc")).toEqual([{ id: "desc" }]);
  });

  it("keeps the single sort and order parameters working", () => {
    expect(buildCardOrderBy("name", "desc")).toEqual([
      { name: "desc" },
      { id: "asc" },
    ]);
  });

  it("stacks rules in order, empty values last in both directions", () => {
    expect(buildCardOrderBy("counter:desc,cost:asc,name:desc")).toEqual([
      { counter: { sort: "desc", nulls: "last" } },
      { cost: { sort: "asc", nulls: "last" } },
      { name: "desc" },
      { id: "asc" },
    ]);
  });

  it("uses the first rule for a repeated field and stops at card ID", () => {
    expect(buildCardOrderBy("cost:asc,cost:desc,id:desc,name:asc")).toEqual([
      { cost: { sort: "asc", nulls: "last" } },
      { id: "desc" },
    ]);
  });
});

describe("buildCardFilterClause", () => {
  it("matches any of several sets, costs and powers", () => {
    expect(
      buildCardFilterClause({
        set: "OP-01,OP-02",
        cost: "1,3",
        power: "5000,6000",
      })
    ).toEqual({
      cardSets: { some: { setLabel: { in: ["OP-01", "OP-02"] } } },
      cost: { in: [1, 3] },
      power: { in: [5000, 6000] },
    });
  });

  it("keeps a single set and min/max ranges working", () => {
    expect(
      buildCardFilterClause({ set: "OP-01", costMin: "2", costMax: "4" })
    ).toEqual({
      cardSets: { some: { setLabel: "OP-01" } },
      cost: { gte: 2, lte: 4 },
    });
  });

  it("treats the all-sets value as no set filter", () => {
    expect(buildCardFilterClause({ set: "all" })).toEqual({});
  });

  it("matches cards with no Counter, alone or beside exact values", () => {
    expect(buildCardFilterClause({ counter: "none" })).toEqual({
      AND: [{ counter: null }],
    });
    expect(buildCardFilterClause({ counter: "none,2000" })).toEqual({
      AND: [{ OR: [{ counter: null }, { counter: { in: [2000] } }] }],
    });
    expect(buildCardFilterClause({ counter: "1000,2000" })).toEqual({
      counter: { in: [1000, 2000] },
    });
  });

  it("ignores values that are not whole numbers", () => {
    expect(
      buildCardFilterClause({
        cost: "x,,3,1.5,-1,99999999999",
        power: "lots",
        counter: "None,?",
        block: "one",
      })
    ).toEqual({ cost: { in: [3] } });
  });

  it("matches any picked card effect in one clause, across tag groups", () => {
    expect(
      buildCardFilterClause({ effects: "on_play,draw,not_an_effect" })
    ).toEqual({
      AND: [{ effectTags: { hasSome: ["trigger:on_play", "hand:draw"] } }],
    });
    expect(buildCardFilterClause({ effects: "not_an_effect" })).toEqual({});
  });

  it("filters by one effect tag", () => {
    expect(buildCardFilterClause({ effectTags: "trigger:on_play" })).toEqual({
      AND: [{ effectTags: { hasSome: ["trigger:on_play"] } }],
    });
  });

  it("ORs effect tags within one facet group", () => {
    expect(
      buildCardFilterClause({ effectTags: "removal:ko,removal:bounce" })
    ).toEqual({
      AND: [
        {
          effectTags: {
            hasSome: ["removal:ko", "removal:bounce"],
          },
        },
      ],
    });
  });

  it("ANDs effect tags across facet groups", () => {
    expect(
      buildCardFilterClause({
        effectTags: "trigger:on_play,removal:ko,removal:bounce",
      })
    ).toEqual({
      AND: [
        { effectTags: { hasSome: ["trigger:on_play"] } },
        {
          effectTags: {
            hasSome: ["removal:ko", "removal:bounce"],
          },
        },
      ],
    });
  });

  it("drops effect tags outside the Tier 1 vocabulary", () => {
    expect(
      buildCardFilterClause({
        effectTags: "trigger:on_play,unknown:not_a_real_tag",
      })
    ).toEqual({
      AND: [{ effectTags: { hasSome: ["trigger:on_play"] } }],
    });
  });

  it("ignores an entirely unknown tag list, including unknown values in known groups", () => {
    expect(
      buildCardFilterClause({
        effectTags: "trigger:unknown,removal:unknown,unknown:ko",
      })
    ).toEqual({});
  });

  it("filters effect-referenced traits independently", () => {
    expect(
      buildCardFilterClause({ effectTraits: "Straw Hat Crew,Navy" })
    ).toEqual({
      effectTraits: { hasSome: ["Straw Hat Crew", "Navy"] },
    });
  });

  it("keeps printed traits and effect-referenced traits independent", () => {
    expect(
      buildCardFilterClause({
        traits: "Supernovas",
        effectTraits: "Straw Hat Crew",
      })
    ).toEqual({
      traits: { hasSome: ["Supernovas"] },
      effectTraits: { hasSome: ["Straw Hat Crew"] },
    });
  });

  it("filters by minimum printed counter", () => {
    expect(buildCardFilterClause({ counterMin: "1" })).toEqual({
      counter: { gte: 1 },
    });
  });

  it("accepts zero as the maximum printed counter", () => {
    expect(buildCardFilterClause({ counterMax: "0" })).toEqual({
      counter: { lte: 0 },
    });
  });

  it("uses range comparisons that exclude null printed counters", () => {
    expect(
      buildCardFilterClause({ counterMin: "0", counterMax: "2000" })
    ).toEqual({
      counter: { gte: 0, lte: 2000 },
    });
  });
});
