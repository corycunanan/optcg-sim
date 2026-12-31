"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  DECK_PREVIEW_COOKIE,
  parseDeckPreview,
  serializeDeckPreview,
  type DeckPreview,
} from "@/lib/decks/deck-preview";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

const listeners = new Set<() => void>();
/** The last choice made here, for browsers that refuse the cookie. */
let chosen: string | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readPreview() {
  if (chosen !== undefined) return chosen;
  const prefix = `${DECK_PREVIEW_COOKIE}=`;
  return document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(prefix))
    ?.slice(prefix.length);
}

/** The remembered layout, shared by every deck. `initial` is the raw cookie
 *  the server read, so the first paint already matches. */
export function useDeckPreview(initial: string | undefined) {
  const raw = useSyncExternalStore(subscribe, readPreview, () => initial);
  const preview = useMemo(() => parseDeckPreview(raw), [raw]);

  const setPreview = useCallback((next: DeckPreview) => {
    chosen = serializeDeckPreview(next);
    document.cookie = `${DECK_PREVIEW_COOKIE}=${chosen}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
    for (const listener of listeners) listener();
  }, []);

  return [preview, setPreview] as const;
}
