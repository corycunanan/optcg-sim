"use client";

import { useSyncExternalStore } from "react";

/**
 * The art picked for a card on the Cards page. It lasts until reload, so the
 * tile, the card dialog and "Add to deck" all agree on it.
 */
const picked = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** `null` is the card's original art. */
export function pickArt(cardId: string, imageUrl: string | null) {
  if (imageUrl) picked.set(cardId, imageUrl);
  else picked.delete(cardId);
  listeners.forEach((listener) => listener());
}

export function usePickedArt(cardId: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => picked.get(cardId) ?? null,
    () => null
  );
}
