/**
 * What the Cards page shows, read from and written to its address
 * (docs/design/CARDS-AND-DECKS-SPEC.md §5). Pure, so the server's first page
 * and the client's later ones ask for the same cards.
 */

import { ALL_CARD_SETS_FILTER } from "@/lib/cards/browser-params";
import { NOT_BANNED_FILTER } from "@/lib/cards/banned-cards";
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
export type CardTypeName = (typeof CARD_TYPES)[number];

/** Sort fields as the address and GET /api/cards name them, in the order
 *  "Add sort" offers them. */
export const SORT_FIELDS = ["id", "cost", "power", "counter", "name"] as const;
export type SortField = (typeof SORT_FIELDS)[number];
export interface SortRule {
  field: SortField;
  direction: "asc" | "desc";
}

export const DISPLAYS = ["type", "grid", "list"] as const;
export type CardsDisplay = (typeof DISPLAYS)[number];

export interface CardsQuery {
  /** Search text, "" when it is missing or too short to run. */
  q: string;
  /** Picked sets. `null`: the address doesn't say, see `effectiveSets`. */
  sets: string[] | null;
  picks: FilterPicks;
  linkOnly: LinkOnlyFilters;
  /** First rule first. Empty: by set number. */
  sort: SortRule[];
  display: CardsDisplay;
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

/** `cost:desc,name:asc`, or an older link's `sort=cost&order=desc`. Fields the
 *  Sort menu doesn't have are dropped. */
function parseSort(sort: string | null, order: string | null): SortRule[] {
  const rules: SortRule[] = [];
  for (const rule of splitList(sort)) {
    const [name, direction = order === "desc" ? "desc" : "asc"] =
      rule.split(":");
    const field = SORT_FIELDS.find((known) => known === name);
    if (!field || rules.some((other) => other.field === field)) continue;
    if (direction !== "asc" && direction !== "desc") continue;
    rules.push({ field, direction });
  }
  return rules;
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
    sort: parseSort(params.get("sort"), params.get("order")),
    display:
      DISPLAYS.find((display) => display === params.get("display")) ?? "grid",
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
  if (query.sort.length > 0) {
    params.set(
      "sort",
      query.sort.map(({ field, direction }) => `${field}:${direction}`).join()
    );
  }
  return params;
}

export interface CardsSection {
  /** null: the only section, with every card. */
  type: CardTypeName | null;
  /** What GET /api/cards is asked for its cards. */
  search: string;
}

/**
 * The searches behind what is on screen. By type runs one per card type, so
 * each section has its own total and its own next cards. Banned cards are left
 * out unless the visitor's setting shows them; that stays out of the page's
 * address, so a shared link follows the settings of whoever opens it.
 */
export function toSections(
  query: CardsQuery,
  latestSet: string,
  showBanned: boolean
): CardsSection[] {
  const toSearch = (shown: CardsQuery) => {
    const params = toSearchParams(shown, latestSet);
    // A link that asks for banned cards by name still gets them.
    if (!showBanned && !params.has("ban")) params.set("ban", NOT_BANNED_FILTER);
    return params.toString();
  };
  if (query.display !== "type") {
    return [{ type: null, search: toSearch(query) }];
  }
  const { type: picked } = query.picks;
  const sets = effectiveSets(query, latestSet);
  return CARD_TYPES.filter(
    (type) => picked.length === 0 || picked.includes(type)
  ).map((type) => {
    const picks = { ...query.picks, type: [type] };
    return { type, search: toSearch({ ...query, sets, picks }) };
  });
}

/** Names what is on screen, apart from the open card. */
export function toViewKey(query: CardsQuery, latestSet: string): string {
  return toCardsHref({ ...query, card: null }, latestSet);
}

/** The address of a query. It always names its sets, so it stays the same
 *  view when a newer set comes out. */
export function toCardsHref(query: CardsQuery, latestSet: string): string {
  const params = toSearchParams(query, latestSet);
  if (query.display !== "grid") params.set("display", query.display);
  if (query.card) params.set("card", query.card);
  // Commas and colons read better unescaped, and are safe in a query string.
  return `/cards?${params.toString().replaceAll("%2C", ",").replaceAll("%3A", ":")}`;
}
