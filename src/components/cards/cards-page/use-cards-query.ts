"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  changeCardsQuery,
  parseCardsQuery,
  toCardsHref,
  toViewKey,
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
  // The deck builder opens over this page at its own address. The page behind
  // it stays as it was.
  const onPage = usePathname() === "/cards";
  const address = useSearchParams().toString();
  const [search, setSearch] = useState(address);
  if (onPage && search !== address) setSearch(address);
  const query = useMemo(
    () => parseCardsQuery(new URLSearchParams(search)),
    [search]
  );

  const newViewRef = useRef(false);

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
      if (toViewKey(next, latestSet) !== toViewKey(current, latestSet)) {
        newViewRef.current = true;
      }
      const href = toCardsHref(next, latestSet);
      if (replace) window.history.replaceState(null, "", href);
      else window.history.pushState(null, "", href);
    },
    [latestSet]
  );

  return { query, onPage, changeQuery, newViewRef };
}
