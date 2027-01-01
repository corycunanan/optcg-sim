"use client";

import { useEffect, useEffectEvent, useState } from "react";

function nearestScroller(element: Element): Element | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/**
 * Infinite scroll. Put the returned ref on an element after the last row;
 * `onLoadMore` runs once that marker is within a screen of the scroll area.
 * `loaded` is how many rows there are: whenever it grows the marker is checked
 * again, so a page too short to push it away keeps loading.
 */
export function useLoadMore({
  onLoadMore,
  loaded,
  disabled = false,
}: {
  onLoadMore: () => void;
  loaded: number;
  disabled?: boolean;
}) {
  const [marker, setMarker] = useState<Element | null>(null);
  const loadMore = useEffectEvent(onLoadMore);

  useEffect(() => {
    if (!marker || disabled || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      // A margin only reaches into the scroll area that is the root.
      { root: nearestScroller(marker), rootMargin: "100% 0px" }
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, [marker, disabled, loaded]);

  return setMarker;
}
