"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Calls `onLoadMore` when the marker is within one screen of the visible part
 * of its scroll area. Observing starts over whenever `loaded` changes, so a
 * short page that leaves the marker in sight loads the next one too.
 */
export function useLoadMore(
  scrollRef: RefObject<HTMLElement | null>,
  loaded: unknown,
  onLoadMore: () => void
) {
  const markerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onLoadMore();
      },
      // The scroll area itself: a margin on the window has no effect inside it.
      { root: scrollRef.current, rootMargin: "100% 0px" }
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, [scrollRef, loaded, onLoadMore]);

  return markerRef;
}
