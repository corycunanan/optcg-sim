/**
 * Card search results that grow as the visitor scrolls. They live outside
 * React, so leaving the page and coming back, or pressing Back after a filter
 * change, finds the cards that were already loaded.
 */

import { ApiError, apiGet } from "@/lib/api-client";
import {
  CardSearchResponseSchema,
  type CardSearchResult,
} from "@/lib/validators/cards";

/** Whole rows at 5, 4, 3 and 2 across. */
export const CARDS_PAGE_SIZE = 60;

/** Searches kept for Back. By type takes up to four of them at a time. */
const KEPT_SEARCHES = 24;

export interface CardResults {
  cards: CardSearchResult[];
  total: number;
}

export type LoadFailure = "failed" | "too-many-requests";

export interface CardResultsState {
  /** null until the first cards arrive. */
  results: CardResults | null;
  loading: boolean;
  failure: LoadFailure | null;
}

export type CardResultsStates = ReadonlyMap<string, CardResultsState>;

const NOTHING_LOADED: CardResultsState = {
  results: null,
  loading: false,
  failure: null,
};

export function hasMoreCards({ cards, total }: CardResults): boolean {
  return cards.length < total;
}

function append(
  before: CardResults | null,
  cards: CardSearchResult[],
  total: number
): CardResults {
  const known = new Set(before?.cards.map((card) => card.id));
  const added = cards.filter((card) => !known.has(card.id));
  const all = [...(before?.cards ?? []), ...added];
  // A page with nothing new means the list changed on the server meanwhile.
  // Stop there rather than ask for it forever.
  return { cards: all, total: added.length > 0 ? total : all.length };
}

export function createCardResultsStore() {
  let states: CardResultsStates = new Map();
  const scrollTops = new Map<string, number>();
  const listeners = new Set<() => void>();

  const set = (search: string, state: CardResultsState) => {
    // Last touched goes last, so the first one is the one to forget.
    const next = new Map(states);
    next.delete(search);
    next.set(search, state);
    for (const [oldest, { loading }] of next) {
      if (next.size <= KEPT_SEARCHES) break;
      if (!loading) next.delete(oldest);
    }
    states = next;
    listeners.forEach((listener) => listener());
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** What is known about each search that ran. A new map on every change. */
    getAll(): CardResultsStates {
      return states;
    },

    /** Loads the first cards, or the next ones. One request at a time. */
    async load(search: string, loaded: CardResults | null = null) {
      const state = states.get(search) ?? {
        ...NOTHING_LOADED,
        results: loaded,
      };
      const { results } = state;
      if (state.loading || (results && !hasMoreCards(results))) return;

      set(search, { results, loading: true, failure: null });
      const page = Math.floor((results?.cards.length ?? 0) / CARDS_PAGE_SIZE);
      try {
        const { data, pagination } = await apiGet(
          `/api/cards?${search}&page=${page + 1}&limit=${CARDS_PAGE_SIZE}`,
          CardSearchResponseSchema
        );
        set(search, {
          results: append(results, data, pagination.total),
          loading: false,
          failure: null,
        });
      } catch (error) {
        const limited = error instanceof ApiError && error.status === 429;
        set(search, {
          results,
          loading: false,
          failure: limited ? "too-many-requests" : "failed",
        });
      }
    },

    /** `view` is a `toViewKey`. */
    rememberScroll(view: string, scrollTop: number) {
      scrollTops.set(view, scrollTop);
    },
    scrollTopOf(view: string): number {
      return scrollTops.get(view) ?? 0;
    },
  };
}

export type CardResultsStore = ReturnType<typeof createCardResultsStore>;

/** The page's store. Only filled in the browser. */
export const cardResultsStore = createCardResultsStore();
