"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { cardDecksStore as store } from "@/lib/decks/card-decks-store";
import type { CardSearchResult } from "@/lib/validators/cards";

/** Finds out which of the visitor's decks hold the cards on screen. */
export function useDeckHoldings(
  cards: readonly CardSearchResult[],
  /** False while the deck builder covers the page. */
  onPage: boolean
) {
  const enabled = useSession().status === "authenticated" && onPage;

  // Going back to a page that shows decks must not find the old ones.
  const router = useRouter();
  const saves = useSyncExternalStore(
    store.subscribe,
    store.getSaves,
    store.getSaves
  );
  useEffect(() => {
    // Once the presses stop, or on the way out.
    if (saves === 0) return;
    let done = false;
    const refresh = () => {
      if (!done) router.refresh();
      done = true;
    };
    const timer = setTimeout(refresh, 1000);
    return () => {
      clearTimeout(timer);
      if (store.getSaves() === saves) refresh();
    };
  }, [saves, router]);

  // Decks may have changed in the builder, or since the last visit.
  useEffect(() => {
    if (enabled) store.forgetHoldings();
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void store.loadHoldings(
      cards.filter(({ type }) => type !== "Leader").map(({ id }) => id)
    );
  }, [enabled, cards]);
}
