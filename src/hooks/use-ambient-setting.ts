"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  isAmbientSetting,
  type AmbientSetting,
} from "@/lib/game/ambient-drift";

/**
 * The board's ambient drift (OPT-1175): leaves by default, petals, or off.
 * A display preference for this device, kept in local storage; it never
 * reaches the game server.
 */
export const AMBIENT_STORAGE_KEY = "optcg:board-ambient";
export const DEFAULT_AMBIENT: AmbientSetting = "leaves";

export const AMBIENT_LABELS: Record<AmbientSetting, string> = {
  leaves: "Leaves",
  petals: "Petals",
  off: "Off",
};

const listeners = new Set<() => void>();
/** This page's choice, for browsers that refuse local storage. */
let chosenHere: AmbientSetting | null = null;

function read(): AmbientSetting {
  if (chosenHere) return chosenHere;
  if (typeof window === "undefined") return DEFAULT_AMBIENT;
  try {
    const stored = window.localStorage.getItem(AMBIENT_STORAGE_KEY);
    return isAmbientSetting(stored) ? stored : DEFAULT_AMBIENT;
  } catch {
    return DEFAULT_AMBIENT;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => listeners.delete(listener);
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === AMBIENT_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAmbientSetting(): {
  setting: AmbientSetting;
  choose: (setting: AmbientSetting) => void;
} {
  const setting = useSyncExternalStore(subscribe, read, () => DEFAULT_AMBIENT);
  const choose = useCallback((next: AmbientSetting) => {
    chosenHere = next;
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(AMBIENT_STORAGE_KEY, next);
    } catch {
      // Private mode: the choice lasts until the page reloads.
    }
    for (const listener of listeners) listener();
  }, []);
  return { setting, choose };
}
