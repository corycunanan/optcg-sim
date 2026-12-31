/**
 * Card search query builder.
 *
 * Builds a Prisma `where` clause, validated `orderBy`, and pagination
 * from URL search params. Shared by GET /api/cards and the server-rendered card
 * browser, so the same link returns the same cards on both.
 */

import {
  BanStatus,
  CardType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import {
  MIN_SUBSTRING_SEARCH_LENGTH,
  isSubstringSearchQueryTooShort,
  normalizeSubstringSearchQuery,
} from "@/lib/search-query";
import { ALL_CARD_SETS_FILTER } from "@/lib/cards/browser-params";
import { buildCardEffectsWhere } from "@/lib/cards/card-effects";
import { EFFECT_FACET_GROUPS } from "@shared/effect-facets";

export interface CardSearchParams {
  q?: string;
  color?: string;
  type?: string;
  /** Comma list of exact costs. */
  cost?: string;
  costMin?: string;
  costMax?: string;
  /** Comma list of exact powers. */
  power?: string;
  powerMin?: string;
  powerMax?: string;
  /** Comma list of exact Counter values; `none` matches cards without one. */
  counter?: string;
  counterMin?: string;
  counterMax?: string;
  /** Comma list of set labels; a card matches through any set it appears in. */
  set?: string;
  /** "true" matches sets by first printing only, and drops reprints. */
  originOnly?: string;
  block?: string;
  rarity?: string;
  ban?: string;
  traits?: string;
  effectTags?: string;
  effectTraits?: string;
  /** Comma list of friendly card effects (`CARD_EFFECTS`); any may match. */
  effects?: string;
  attribute?: string;
  page?: string;
  limit?: string;
  sort?: string;
  order?: string;
}

/** Counter filter value for cards that print no Counter. */
export const NO_COUNTER_FILTER = "none";

/** Sort fields that can be empty; cards without a value always come last. */
const NULLABLE_SORT_FIELDS = ["cost", "power", "counter"] as const;
const REQUIRED_SORT_FIELDS = [
  "id",
  "name",
  "type",
  "rarity",
  "blockNumber",
] as const;
type NullableSortField = (typeof NULLABLE_SORT_FIELDS)[number];
type CardSortField = NullableSortField | (typeof REQUIRED_SORT_FIELDS)[number];
const NULLABLE_SORT_FIELD_SET = new Set<string>(NULLABLE_SORT_FIELDS);
const SORT_FIELD_SET = new Set<string>([
  ...NULLABLE_SORT_FIELDS,
  ...REQUIRED_SORT_FIELDS,
]);
const CARD_TYPES = new Set<string>(Object.values(CardType));
const BAN_STATUSES = new Set<string>(Object.values(BanStatus));
const EFFECT_FACET_TAG_GROUPS = new Map<string, string>();

for (const group of EFFECT_FACET_GROUPS) {
  for (const tag of group.tags) {
    EFFECT_FACET_TAG_GROUPS.set(tag.id, group.id);
  }
}

function isCardType(value: string): value is CardType {
  return CARD_TYPES.has(value);
}

function isBanStatus(value: string): value is BanStatus {
  return BAN_STATUSES.has(value);
}

function isSortField(value: string): value is CardSortField {
  return SORT_FIELD_SET.has(value);
}

function isNullableSortField(value: CardSortField): value is NullableSortField {
  return NULLABLE_SORT_FIELD_SET.has(value);
}

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Whole numbers only; anything else in the list is ignored. */
function splitIntegers(value: string | undefined): number[] {
  return splitList(value)
    .filter((item) => /^\d{1,9}$/.test(item))
    .map(Number);
}

/** `gte`/`lte` bounds and an exact list for one numeric column. */
function numberFilter(
  exact: number[],
  minParam: string | undefined,
  maxParam: string | undefined
): Prisma.IntNullableFilter<"Card"> | undefined {
  const min = parseInt(minParam || "");
  const max = parseInt(maxParam || "");
  const filter: Prisma.IntNullableFilter<"Card"> = {
    ...(isNaN(min) ? {} : { gte: min }),
    ...(isNaN(max) ? {} : { lte: max }),
    ...(exact.length > 0 ? { in: exact } : {}),
  };
  return Object.keys(filter).length > 0 ? filter : undefined;
}

/**
 * Printed traits containing the query, ignoring case. `traits` is an array, so
 * a partial match has to be resolved to whole trait names first.
 */
async function findTraitsMatching(
  prisma: Pick<PrismaClient, "$queryRaw">,
  query: string
): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ value: string }[]>`
    SELECT DISTINCT trait AS "value"
    FROM "cards", unnest("traits") AS trait
    WHERE trait ILIKE ${`%${query}%`}
  `;
  return rows.map(({ value }) => value);
}

/**
 * Full `where` clause for a search, text included. A query matches a card's
 * name, effect text, Trigger text or traits.
 */
export async function resolveCardWhereClause(
  prisma: Pick<PrismaClient, "$queryRaw">,
  params: CardSearchParams
): Promise<Prisma.CardWhereInput> {
  const where = buildCardFilterClause(params);

  if (isSubstringSearchQueryTooShort(params.q)) {
    throw new RangeError(
      `Card search queries must be at least ${MIN_SUBSTRING_SEARCH_LENGTH} characters`
    );
  }

  const query = normalizeSubstringSearchQuery(params.q);
  if (!query) return where;

  const contains = { contains: query, mode: "insensitive" } as const;
  const traits = await findTraitsMatching(prisma, query);
  where.OR = [
    { name: contains },
    { effectText: contains },
    { triggerText: contains },
    ...(traits.length > 0 ? [{ traits: { hasSome: traits } }] : []),
  ];
  return where;
}

/**
 * Every filter except the text query. Values within one filter match any;
 * different filters all have to match. Values that can't be used are ignored.
 */
export function buildCardFilterClause(
  params: CardSearchParams
): Prisma.CardWhereInput {
  const where: Prisma.CardWhereInput = {};
  const and: Prisma.CardWhereInput[] = [];

  if (params.color) {
    where.color = { hasSome: params.color.split(",") };
  }

  if (params.type) {
    const types = params.type.split(",").filter(isCardType);
    if (types.length > 0) where.type = { in: types };
  }

  const cost = numberFilter(
    splitIntegers(params.cost),
    params.costMin,
    params.costMax
  );
  if (cost) where.cost = cost;

  const power = numberFilter(
    splitIntegers(params.power),
    params.powerMin,
    params.powerMax
  );
  if (power) where.power = power;

  // "None" can't share an `in` list with numbers: SQL never matches NULL there.
  const counters = splitIntegers(params.counter);
  const includesNoCounter = splitList(params.counter).includes(
    NO_COUNTER_FILTER
  );
  const counter = numberFilter(
    includesNoCounter ? [] : counters,
    params.counterMin,
    params.counterMax
  );
  if (counter) where.counter = counter;
  if (includesNoCounter) {
    and.push(
      counters.length > 0
        ? { OR: [{ counter: null }, { counter: { in: counters } }] }
        : { counter: null }
    );
  }

  const originOnly = params.originOnly === "true";
  const sets = params.set === ALL_CARD_SETS_FILTER ? [] : splitList(params.set);
  if (sets.length > 0) {
    const label = sets.length === 1 ? sets[0] : { in: sets };
    if (originOnly) {
      where.originSet = label;
    } else {
      where.cardSets = { some: { setLabel: label } };
    }
  } else if (originOnly) {
    where.isReprint = false;
  }

  const blocks = splitIntegers(params.block);
  if (blocks.length > 0) where.blockNumber = { in: blocks };

  if (params.rarity) {
    where.rarity = { in: params.rarity.split(",") };
  }

  if (params.ban) {
    const statuses = params.ban.split(",").filter(isBanStatus);
    if (statuses.length > 0) where.banStatus = { in: statuses };
  }

  if (params.traits) {
    where.traits = { hasSome: params.traits.split(",") };
  }

  if (params.effectTags) {
    const tagsByGroup = new Map<string, string[]>();

    for (const tag of params.effectTags.split(",")) {
      const group = EFFECT_FACET_TAG_GROUPS.get(tag);
      if (!group) continue;

      const groupTags = tagsByGroup.get(group);
      if (groupTags) {
        groupTags.push(tag);
      } else {
        tagsByGroup.set(group, [tag]);
      }
    }

    for (const tags of tagsByGroup.values()) {
      and.push({ effectTags: { hasSome: tags } });
    }
  }

  const effects = buildCardEffectsWhere(splitList(params.effects));
  if (effects) and.push(effects);

  if (params.effectTraits) {
    where.effectTraits = { hasSome: params.effectTraits.split(",") };
  }

  if (params.attribute) {
    where.attribute = { hasSome: params.attribute.split(",") };
  }

  if (and.length > 0) where.AND = and;
  return where;
}

/**
 * Sort rules in order: `cost:desc,name:asc`. A rule without a direction takes
 * `order`, which is how the original single `sort=cost&order=desc` reads.
 * Card ID always ends the list so paging never repeats or skips a card.
 */
export function buildCardOrderBy(
  sort?: string,
  order?: string
): Prisma.CardOrderByWithRelationInput[] {
  const defaultDirection = order === "desc" ? "desc" : "asc";
  const orderBy: Prisma.CardOrderByWithRelationInput[] = [];
  const used = new Set<CardSortField>();

  for (const rule of splitList(sort)) {
    const [field, direction = defaultDirection, ...rest] = rule.split(":");
    if (!isSortField(field) || used.has(field) || rest.length > 0) continue;
    if (direction !== "asc" && direction !== "desc") continue;

    used.add(field);
    orderBy.push(
      isNullableSortField(field)
        ? { [field]: { sort: direction, nulls: "last" } }
        : { [field]: direction }
    );
    // IDs are unique, so nothing after them can change the order.
    if (field === "id") return orderBy;
  }

  // With no usable rule, `order` alone still flips the default ID order.
  return [...orderBy, { id: orderBy.length === 0 ? defaultDirection : "asc" }];
}

export function buildCardPagination(page?: string, limit?: string) {
  const parsedPage = Math.max(1, parseInt(page || "1") || 1);
  const parsedLimit = Math.min(Math.max(1, parseInt(limit || "40") || 40), 100);
  return {
    page: parsedPage,
    limit: parsedLimit,
    skip: (parsedPage - 1) * parsedLimit,
  };
}
