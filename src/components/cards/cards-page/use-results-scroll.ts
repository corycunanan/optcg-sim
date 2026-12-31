"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { cardResultsStore as store } from "@/lib/cards/card-results";

/**
 * A new search starts at the top. Coming back to an earlier one, from another
 * page or with the Back button, returns to where it was left.
 */
export function useResultsScroll(
  scrollRef: RefObject<HTMLElement | null>,
  /** The search whose cards are on screen. */
  shownSearch: string | undefined,
  /** Set by a change on this page, unlike Back. Reset once it is handled. */
  newSearchRef: RefObject<boolean>
) {
  const placedSearch = useRef<string>(undefined);

  useLayoutEffect(() => {
    const area = scrollRef.current;
    if (!area || !shownSearch || placedSearch.current === shownSearch) return;
    placedSearch.current = shownSearch;
    area.scrollTop = newSearchRef.current ? 0 : store.scrollTopOf(shownSearch);
    newSearchRef.current = false;
  }, [scrollRef, shownSearch, newSearchRef]);

  return () => {
    if (placedSearch.current && scrollRef.current) {
      store.rememberScroll(placedSearch.current, scrollRef.current.scrollTop);
    }
  };
}
