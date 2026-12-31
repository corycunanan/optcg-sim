"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A function that never changes identity but always runs the latest version,
 * for passing event handlers to long lists of memoized rows. Call it from
 * events only, not while rendering.
 */
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result
): (...args: Args) => Result {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}
