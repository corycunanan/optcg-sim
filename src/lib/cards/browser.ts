import { prisma } from "@/lib/db";
import {
  isSubstringSearchQueryTooShort,
  normalizeSubstringSearchQuery,
} from "@/lib/search-query";
import {
  ALL_CARD_SETS_FILTER,
  clampCardBrowserPage,
  parseCardBrowserPage,
} from "@/lib/cards/browser-params";
import { CARD_BROWSER_SELECT } from "@/lib/cards/card-select";
import { getLatestBoosterSet } from "@/lib/cards/latest-set";
import {
  buildCardFilterClause,
  buildCardOrderBy,
  resolveCardWhereClause,
  type CardSearchParams,
} from "@/lib/cards/search";
import type { CardBrowserProps } from "@/components/admin/card-browser/card-browser";

export type CardBrowserSearchParams = Record<
  string,
  string | string[] | undefined
>;

export type CardBrowserData = Omit<
  CardBrowserProps,
  "routePath" | "renderDetailActions"
>;

/** Filters the page hands straight to the shared search, as /api/cards does. */
const PASS_THROUGH_FILTERS = [
  "color",
  "type",
  "cost",
  "costMin",
  "costMax",
  "power",
  "powerMin",
  "powerMax",
  "counter",
  "counterMin",
  "counterMax",
  "block",
  "rarity",
  "ban",
  "traits",
  "effectTags",
  "effectTraits",
  "effects",
  "attribute",
  "originOnly",
] as const satisfies readonly (keyof CardSearchParams)[];

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export async function getCardBrowserData(
  params: CardBrowserSearchParams
): Promise<CardBrowserData> {
  const rawQuery = normalizeSubstringSearchQuery(firstParam(params.q));
  const q = isSubstringSearchQueryTooShort(rawQuery) ? "" : rawQuery;
  const rawSet = firstParam(params.set);
  const browseAllSets = rawSet === ALL_CARD_SETS_FILTER;
  const set = browseAllSets ? "" : rawSet;
  const filters: CardSearchParams = {};
  for (const key of PASS_THROUGH_FILTERS) {
    const value = firstParam(params[key]);
    if (value) filters[key] = value;
  }
  const requestedPage = parseCardBrowserPage(firstParam(params.page) || "1");
  const limit = 20;

  let effectiveSet = set;
  let where = await resolveCardWhereClause(prisma, { ...filters, q, set });
  // A visit that narrows nothing opens on the latest booster set. Filters whose
  // values were all unusable count as narrowing nothing.
  if (!browseAllSets && Object.keys(where).length === 0) {
    effectiveSet = await getLatestBoosterSet();
    where = buildCardFilterClause({ set: effectiveSet });
  }

  const [sets, total] = await Promise.all([
    prisma.cardSet.findMany({
      distinct: ["setLabel"],
      select: { setLabel: true, setName: true, packId: true },
      orderBy: { packId: "asc" },
    }),
    prisma.card.count({ where }),
  ]);
  const { page, totalPages } = clampCardBrowserPage(
    requestedPage,
    total,
    limit
  );
  const initialCards = await prisma.card.findMany({
    where,
    orderBy: buildCardOrderBy(
      firstParam(params.sort),
      firstParam(params.order)
    ),
    skip: (page - 1) * limit,
    take: limit,
    select: CARD_BROWSER_SELECT,
  });

  return {
    initialCards,
    total,
    page,
    totalPages,
    sets,
    currentFilters: {
      q,
      color: filters.color ?? "",
      type: filters.type ?? "",
      set: effectiveSet,
      block: filters.block ?? "",
      effectTags: filters.effectTags ?? "",
      effectTraits: filters.effectTraits ?? "",
      counterMin: filters.counterMin ?? "",
      counterMax: filters.counterMax ?? "",
      originOnly: filters.originOnly ?? "",
    },
  };
}
