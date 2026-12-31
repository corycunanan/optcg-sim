"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  cardResultsStore as store,
  hasMoreCards,
  type CardResults,
  type CardResultsStates,
  type LoadFailure,
} from "@/lib/cards/card-results";
import type { CardsSection, CardTypeName } from "@/lib/cards/cards-query";

export interface ShownSection {
  type: CardTypeName | null;
  results: CardResults;
}

export interface ShownCards {
  /** The view these cards belong to. */
  view: string;
  /** Sections with cards, in order. */
  sections: ShownSection[];
}

export interface CardResultsView {
  /** What to show: while a new view loads, still the last one's. */
  shown: ShownCards | null;
  /** The first cards of the current view are on their way. */
  pending: boolean;
  /** The first cards of the current view couldn't be loaded. */
  failure: LoadFailure | null;
  /** The next cards couldn't be loaded. */
  moreFailure: LoadFailure | null;
  /** Where the next cards go. null: every card is loaded or folded away. */
  next: CardsSection | null;
  /** Loads the next cards, or tries again after a failure. */
  loadMore: () => void;
}

const NOTHING: CardResultsStates = new Map();

function isSame(a: ShownCards, b: ShownCards) {
  return (
    a.view === b.view &&
    a.sections.length === b.sections.length &&
    a.sections.every(({ results }, i) => results === b.sections[i].results)
  );
}

/**
 * The cards of a view's sections, loaded from the top down. A folded section
 * loads only its first cards, for its total.
 */
export function useCardResults(
  view: string,
  sections: readonly CardsSection[],
  folded: ReadonlySet<CardTypeName>,
  initial: Record<string, CardResults>
): CardResultsView {
  const states = useSyncExternalStore(
    store.subscribe,
    store.getAll,
    () => NOTHING
  );
  const { current, next } = useMemo(() => {
    const all = sections.map(({ type, search }) => {
      const state = states.get(search);
      const results = state?.results ?? initial[search] ?? null;
      return { type, search, state, results };
    });
    const loaded = all.flatMap(({ type, results }) =>
      results && results.total > 0 ? [{ type, results }] : []
    );
    const next = all.find(
      ({ type, results }) =>
        !results || (hasMoreCards(results) && !(type && folded.has(type)))
    );
    const known = loaded.length > 0 || !next;
    return { current: known ? { view, sections: loaded } : null, next };
  }, [view, sections, folded, initial, states]);

  const [last, setLast] = useState<ShownCards | null>(null);
  if (current && !(last && isSame(last, current))) setLast(current);

  const failure = next?.state?.failure ?? null;
  const pending = !current && !failure;

  const missing = pending && !next?.state ? next?.search : undefined;
  useEffect(() => {
    if (missing) void store.load(missing);
  }, [missing]);

  const loadMore = useCallback(() => {
    if (next) void store.load(next.search, next.results);
  }, [next]);

  return {
    shown: current ?? last,
    pending,
    failure: current ? null : failure,
    moreFailure: current ? failure : null,
    next: next ?? null,
    loadMore,
  };
}
