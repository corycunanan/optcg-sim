/**
 * What the Cards page shows, read from and written to its address
 * (docs/design/CARDS-AND-DECKS-SPEC.md §5). Pure, so the server's first page
 * and the client's later ones ask for the same cards.
 */

import { ALL_CARD_SETS_FILTER } from "@/lib/cards/browser-params";
import {
  isSubstringSearchQueryTooShort,
  normalizeSubstringSearchQuery,
} from "@/lib/search-query";

/** Filters with several picks. The names are the address's parameters. */
export const QUICK_FILTERS = [
  "color",
  "type",
  "cost",
  "power",
  "counter",
  "attribute",
] as const;
export const SIDEBAR_FILTERS = ["traits", "effects", "rarity"] as const;
export type QuickFilter = (typeof QUICK_FILTERS)[number];
export type SidebarFilter = (typeof SIDEBAR_FILTERS)[number];
export type PickFilter = QuickFilter | SidebarFilter;
export type FilterPicks = Record<PickFilter, string[]>;

const PICK_FILTERS: readonly PickFilter[] = [
  ...QUICK_FILTERS,
  ...SIDEBAR_FILTERS,
];

/**
 * Filters older links can carry that no control sets any more. They keep
 * working, count as filters, and go away with "Clear all".
 */
const LINK_ONLY_FILTERS = [
  "costMin",
  "costMax",
  "powerMin",
  "powerMax",
  "counterMin",
  "counterMax",
  "block",
  "ban",
  "effectTags",
  "effectTraits",
  "originOnly",
] as const;
export type LinkOnlyFilters = Partial<
  Record<(typeof LINK_ONLY_FILTERS)[number], string>
>;

export const CARD_TYPES = ["Leader", "Character", "Event", "Stage"] as const;

export interface CardsQuery {
  /** Search text, "" when it is missing or too short to run. */
  q: string;
  /** Picked sets. `null`: the address doesn't say, see `effectiveSets`. */
  sets: string[] | null;
  picks: FilterPicks;
  linkOnly: LinkOnlyFilters;
  /** The card open in the dialog. */
  card: string | null;
}

type ParamsReader = Pick<URLSearchParams, "get">;

function splitList(value: string | null): string[] {
  const items = (value ?? "").split(",").map((item) => item.trim());
  return [...new Set(items.filter(Boolean))];
}

export function noPicks(): FilterPicks {
  return {
    color: [],
    type: [],
    cost: [],
    power: [],
    counter: [],
    attribute: [],
    traits: [],
    effects: [],
    rarity: [],
  };
}

/** Why a quick filter can't be used with the picked types; null when it can. */
export function filterOffReason(
  filter: QuickFilter,
  types: readonly string[]
): string | null {
  if (filter === "counter") {
    return types.includes("Character")
      ? null
      : "Set Type to Character to filter by counter";
  }
  if (types.length === 0) return null;
  if (filter === "cost") {
    return types.every((type) => type === "Leader")
      ? "Leaders have no cost"
      : null;
  }
  if (filter === "power" || filter === "attribute") {
    if (types.some((type) => type !== "Event" && type !== "Stage")) return null;
    const names = ["Event", "Stage"]
      .filter((type) => types.includes(type))
      .map((type) => `${type}s`);
    return `${names.join(" and ")} have no ${filter}`;
  }
  return null;
}

/** A filter that is off has no picks. */
function dropUnusablePicks(picks: FilterPicks): FilterPicks {
  const usable = { ...picks };
  for (const filter of QUICK_FILTERS) {
    if (filterOffReason(filter, picks.type)) usable[filter] = [];
  }
  return usable;
}

export function parseCardsQuery(params: ParamsReader): CardsQuery {
  const q = normalizeSubstringSearchQuery(params.get("q"));
  const set = params.get("set");
  const picks = noPicks();
  for (const filter of PICK_FILTERS) {
    picks[filter] = splitList(params.get(filter));
  }
  picks.type = picks.type.filter((type) =>
    CARD_TYPES.some((known) => known === type)
  );
  const linkOnly: LinkOnlyFilters = {};
  for (const filter of LINK_ONLY_FILTERS) {
    const value = params.get(filter);
    if (value) linkOnly[filter] = value;
  }

  return {
    q: isSubstringSearchQueryTooShort(q) ? "" : q,
    sets: set ? splitList(set === ALL_CARD_SETS_FILTER ? "" : set) : null,
    picks: dropUnusablePicks(picks),
    linkOnly,
    card: params.get("card") || null,
  };
}

/** Next's page `searchParams` in the shape `parseCardsQuery` reads. */
export function toParamsReader(
  params: Record<string, string | string[] | undefined>
): ParamsReader {
  return {
    get: (key) => {
      const value = params[key];
      return (Array.isArray(value) ? value[0] : value) ?? null;
    },
  };
}

export type CardsQueryChange = Partial<Omit<CardsQuery, "picks" | "sets">> & {
  picks?: Partial<FilterPicks>;
  sets?: string[];
};

/** The query after a change. Sets stay as they are shown, also when they come
 *  from the first visit's latest set. */
export function changeCardsQuery(
  query: CardsQuery,
  change: CardsQueryChange,
  latestSet: string
): CardsQuery {
  return {
    ...query,
    sets: effectiveSets(query, latestSet),
    ...change,
    picks: dropUnusablePicks({ ...query.picks, ...change.picks }),
  };
}

/** How many filters are on: the sidebar's, the quick ones, and a link's. */
export function countFilters(query: CardsQuery): number {
  const picked = PICK_FILTERS.reduce(
    (sum, filter) => sum + query.picks[filter].length,
    0
  );
  return picked + Object.keys(query.linkOnly).length;
}

/**
 * The sets to show, empty for every set. An address that narrows nothing opens
 * on the latest booster set.
 */
export function effectiveSets(query: CardsQuery, latestSet: string): string[] {
  if (query.sets) return query.sets;
  const narrows = query.q !== "" || countFilters(query) > 0;
  return narrows || !latestSet ? [] : [latestSet];
}

/**
 * The search a query stands for, as GET /api/cards takes it. Two queries with
 * the same search show the same cards in the same order.
 */
export function toSearchParams(
  query: CardsQuery,
  latestSet: string
): URLSearchParams {
  const params = new URLSearchParams();
  const sets = effectiveSets(query, latestSet);
  params.set("set", sets.length > 0 ? sets.join(",") : ALL_CARD_SETS_FILTER);
  if (query.q) params.set("q", query.q);
  for (const filter of PICK_FILTERS) {
    const picks = query.picks[filter];
    if (picks.length > 0) params.set(filter, picks.join(","));
  }
  for (const [filter, value] of Object.entries(query.linkOnly)) {
    params.set(filter, value);
  }
  return params;
}

/** The address of a query. It always names its sets, so it stays the same
 *  view when a newer set comes out. */
export function toCardsHref(query: CardsQuery, latestSet: string): string {
  const params = toSearchParams(query, latestSet);
  if (query.card) params.set("card", query.card);
  // Commas read better unescaped, and are safe in a query string.
  return `/cards?${params.toString().replaceAll("%2C", ",")}`;
}
