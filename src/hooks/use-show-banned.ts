"use client";

import { useSyncExternalStore } from "react";
import {
  SHOW_BANNED_COOKIE,
  SHOW_BANNED_VALUE,
} from "@/lib/cards/banned-cards";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

const listeners = new Set<() => void>();
/** The last choice made here, for browsers that refuse the cookie. */
let chosen: boolean | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function read(): boolean {
  return (
    chosen ??
    document.cookie
      .split("; ")
      .includes(`${SHOW_BANNED_COOKIE}=${SHOW_BANNED_VALUE}`)
  );
}

export function setShowBanned(show: boolean) {
  chosen = show;
  document.cookie = `${SHOW_BANNED_COOKIE}=${show ? SHOW_BANNED_VALUE : ""}; path=/; max-age=${show ? ONE_YEAR_SECONDS : 0}; samesite=lax`;
  for (const listener of listeners) listener();
}

/** Whether search shows banned cards. `initial` is what the server read from
 *  the cookie, where the first paint depends on it. */
export function useShowBanned(initial = false): boolean {
  return useSyncExternalStore(subscribe, read, () => initial);
}
