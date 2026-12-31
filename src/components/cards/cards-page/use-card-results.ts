"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  cardResultsStore as store,
  type CardResults,
  type LoadFailure,
} from "@/lib/cards/card-results";

export interface ShownResults {
  /** The search these cards answer. */
  search: string;
  results: CardResults;
}

export interface CardResultsView {
  /** The cards to show: while a new search runs, still the last one's. */
  shown: ShownResults | null;
  /** The first cards of the current search are on their way. */
  pending: boolean;
  /** The first cards of the current search couldn't be loaded. */
  failure: LoadFailure | null;
  /** The next cards couldn't be loaded. */
  moreFailure: LoadFailure | null;
  /** Loads the next cards, or tries again after a failure. */
  loadMore: () => void;
}

export function useCardResults(
  search: string,
  initial: { key: string; results: CardResults } | null
): CardResultsView {
  const state = useSyncExternalStore(
    store.subscribe,
    () => store.get(search),
    () => undefined
  );
  const rendered = initial?.key === search ? initial.results : null;
  const results = state?.results ?? rendered;

  const [last, setLast] = useState<ShownResults | null>(null);
  if (results && last?.results !== results) setLast({ search, results });

  const missing = !results && !state;
  useEffect(() => {
    if (missing) void store.load(search);
  }, [missing, search]);

  const loadMore = useCallback(() => {
    void store.load(search, rendered);
  }, [search, rendered]);

  const failure = state?.failure ?? null;
  return {
    shown: results ? { search, results } : last,
    pending: !results && !failure,
    failure: results ? null : failure,
    moreFailure: results ? failure : null,
    loadMore,
  };
}
