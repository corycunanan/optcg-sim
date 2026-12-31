"use client";

import { useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import {
  changeCardsQuery,
  parseCardsQuery,
  toCardsHref,
  toSearchParams,
  type CardsQuery,
  type CardsQueryChange,
} from "@/lib/cards/cards-query";

export type ChangeCardsQuery = (
  /** A function gets the query as it is now, for changes in quick succession. */
  change: CardsQueryChange | ((query: CardsQuery) => CardsQueryChange),
  options?: { replace?: boolean }
) => void;

/**
 * The Cards page's state, which lives in the address. Changes go through the
 * browser's own history: Next keeps `useSearchParams` in step with it and
 * doesn't render the page on the server again.
 */
export function useCardsQuery(latestSet: string) {
  const searchParams = useSearchParams();
  const query = useMemo(() => parseCardsQuery(searchParams), [searchParams]);

  const newSearchRef = useRef(false);

  const changeQuery = useCallback<ChangeCardsQuery>(
    (change, { replace = false } = {}) => {
      // The address is up to date before React has rendered the last change.
      const current = parseCardsQuery(
        new URLSearchParams(window.location.search)
      );
      const next = changeCardsQuery(
        current,
        typeof change === "function" ? change(current) : change,
        latestSet
      );
      const searchOf = (state: CardsQuery) =>
        toSearchParams(state, latestSet).toString();
      if (searchOf(next) !== searchOf(current)) newSearchRef.current = true;
      const href = toCardsHref(next, latestSet);
      if (replace) window.history.replaceState(null, "", href);
      else window.history.pushState(null, "", href);
    },
    [latestSet]
  );

  return { query, changeQuery, newSearchRef };
}
