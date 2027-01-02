"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_PLAYMAT_COLOR,
  isPlaymatColor,
  type PlaymatColor,
} from "@/lib/game/playmat";

/**
 * The playmat colour preset. A display preference for this device, kept in
 * local storage like the board ambience; it never reaches the game server.
 */
export const PLAYMAT_STORAGE_KEY = "optcg:board-playmat";

const listeners = new Set<() => void>();
/** This page's choice, for browsers that refuse local storage. */
let chosenHere: PlaymatColor | null = null;

function read(): PlaymatColor {
  if (chosenHere) return chosenHere;
  if (typeof window === "undefined") return DEFAULT_PLAYMAT_COLOR;
  try {
    const stored = window.localStorage.getItem(PLAYMAT_STORAGE_KEY);
    return isPlaymatColor(stored) ? stored : DEFAULT_PLAYMAT_COLOR;
  } catch {
    return DEFAULT_PLAYMAT_COLOR;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => listeners.delete(listener);
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== PLAYMAT_STORAGE_KEY) return;
    // Another tab chose a mat: storage is the truth again.
    chosenHere = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function usePlaymatSetting(): {
  color: PlaymatColor;
  choose: (color: PlaymatColor) => void;
} {
  const color = useSyncExternalStore(
    subscribe,
    read,
    () => DEFAULT_PLAYMAT_COLOR,
  );
  const choose = useCallback((next: PlaymatColor) => {
    chosenHere = next;
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(PLAYMAT_STORAGE_KEY, next);
    } catch {
      // Private mode: the choice lasts until the page reloads.
    }
    for (const listener of listeners) listener();
  }, []);
  return { color, choose };
}
