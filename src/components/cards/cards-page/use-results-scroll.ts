"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { cardResultsStore as store } from "@/lib/cards/card-results";

/**
 * A new view starts at the top. Coming back to an earlier one, from another
 * page or with the Back button, returns to where it was left.
 */
export function useResultsScroll(
  scrollRef: RefObject<HTMLElement | null>,
  /** The view whose cards are on screen. */
  shownView: string | undefined,
  /** Set by a change on this page, unlike Back. Reset once it is handled. */
  newViewRef: RefObject<boolean>
) {
  const placedView = useRef<string>(undefined);

  useLayoutEffect(() => {
    const area = scrollRef.current;
    if (!area || !shownView || placedView.current === shownView) return;
    placedView.current = shownView;
    area.scrollTop = newViewRef.current ? 0 : store.scrollTopOf(shownView);
    newViewRef.current = false;
  }, [scrollRef, shownView, newViewRef]);

  return () => {
    if (placedView.current && scrollRef.current) {
      store.rememberScroll(placedView.current, scrollRef.current.scrollTop);
    }
  };
}
