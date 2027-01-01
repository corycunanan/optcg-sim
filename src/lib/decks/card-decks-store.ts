/**
 * Which of the visitor's decks hold a card, and which could take it, for "Add
 * to deck" (docs/design/CARDS-AND-DECKS-SPEC.md §6.4). A press changes the
 * numbers at once and saves in the background, one copy at a time and in order,
 * so quick presses are never lost or counted twice.
 */

import { toast } from "sonner";
import type { z } from "zod";
import { ApiError, apiDelete, apiGet, apiPost } from "@/lib/api-client";
import { MAIN_DECK_SIZE } from "@/lib/deck-builder/validation";
import {
  DeckCardChangeResponseSchema,
  DeckHoldingsResponseSchema,
  DecksForCardResponseSchema,
} from "@/lib/validators/decks";

export type DeckOption = z.infer<
  typeof DecksForCardResponseSchema
>["data"][number];
export type HoldingDeck = z.infer<
  typeof DeckHoldingsResponseSchema
>["data"][number]["decks"][number];

export interface DeckOptions {
  /** null until they are loaded. */
  decks: DeckOption[] | null;
  failed: boolean;
}

/** Cards one holdings request may ask about. */
const HOLDINGS_PER_REQUEST = 100;

const NO_DECKS: readonly HoldingDeck[] = [];
const LOADING: DeckOptions = { decks: null, failed: false };

export function canAddCopy({ copies, maxCopies, totalCards }: DeckOption) {
  return copies < maxCopies && totalCards < MAIN_DECK_SIZE;
}

/** Why another copy can't be added. */
export function describeNoRoom({ totalCards }: DeckOption): string {
  return totalCards >= MAIN_DECK_SIZE
    ? `This deck already has ${totalCards} cards`
    : "This deck has all the copies it can";
}

export function createCardDecksStore() {
  const holdings = new Map<string, readonly HoldingDeck[]>();
  const options = new Map<string, DeckOptions>();
  const listeners = new Set<() => void>();
  /** Cards whose holdings are known or on their way. */
  let asked = new Set<string>();
  /** Goes up with every press, so an answer from before it isn't used. */
  const presses = new Map<string, number>();
  const unsaved = new Map<string, number[]>();
  /** How many changes have been saved, for whoever shows decks elsewhere. */
  let saves = 0;
  const saving = new Map<string, Promise<void>>();

  const notify = () => listeners.forEach((listener) => listener());
  const pressesOf = (cardId: string) => presses.get(cardId) ?? 0;

  /** Changes a deck's copies on screen, wherever they show. */
  const show = (cardId: string, deckId: string, step: number) => {
    const known = options.get(cardId);
    const before = known?.decks?.find(({ id }) => id === deckId);
    if (!known?.decks || !before) return;
    const deck = {
      ...before,
      copies: before.copies + step,
      totalCards: before.totalCards + step,
    };
    options.set(cardId, {
      ...known,
      decks: known.decks.map((other) => (other === before ? deck : other)),
    });

    const { id, name, copies } = deck;
    const held = holdings.get(cardId) ?? NO_DECKS;
    const others = held.filter((other) => other.id !== id);
    holdings.set(
      cardId,
      copies > 0 ? [{ id, name, copies }, ...others] : others
    );
    notify();
  };

  const loadOptions = async (cardId: string) => {
    for (;;) {
      const asOf = pressesOf(cardId);
      await Promise.all(
        [...saving]
          .filter(([key]) => key.startsWith(`${cardId}/`))
          .map(([, done]) => done)
      );
      let loaded: DeckOption[] | null = null;
      try {
        const { data } = await apiGet(
          `/api/cards/${encodeURIComponent(cardId)}/decks`,
          DecksForCardResponseSchema
        );
        loaded = data;
      } catch {
        // Shown in the menu, with a way to try again.
      }
      if (asOf !== pressesOf(cardId)) continue;
      const shown = options.get(cardId)?.decks;
      if (loaded && shown) {
        // An open menu keeps its order, though each change makes that deck the
        // last edited.
        const orderOf = (deck: DeckOption) => {
          const index = shown.findIndex(({ id }) => id === deck.id);
          return index < 0 ? shown.length : index;
        };
        loaded.sort((a, b) => orderOf(a) - orderOf(b));
      }
      options.set(cardId, {
        decks: loaded ?? shown ?? null,
        failed: !loaded && !shown,
      });
      notify();
      return;
    }
  };

  const save = async (
    cardId: string,
    deck: DeckOption,
    steps: number[],
    artUrl: string | null
  ) => {
    const url = `/api/decks/${encodeURIComponent(deck.id)}/cards/${encodeURIComponent(cardId)}`;
    // One toast per card and deck: more presses update it.
    const toastId = `deck-card:${cardId}/${deck.id}`;
    try {
      while (steps.length > 0) {
        const { data } = await (steps[0] > 0
          ? apiPost(
              url,
              { selectedArtUrl: artUrl },
              DeckCardChangeResponseSchema
            )
          : apiDelete(url, DeckCardChangeResponseSchema));
        steps.shift();
        saves++;
        notify();
        toast.success(
          data.copies > 0
            ? `${deck.name} now has ${data.copies} ${data.copies === 1 ? "copy" : "copies"}`
            : `Removed from ${deck.name}`,
          { id: toastId, description: null }
        );
      }
    } catch (error) {
      const lost = steps.splice(0).reduce((sum, step) => sum + step, 0);
      show(cardId, deck.id, -lost);
      toast.error(`Couldn't update ${deck.name}.`, {
        id: toastId,
        description:
          error instanceof ApiError
            ? error.message
            : "Check your connection, then try again.",
      });
      // The save may have reached the deck without its answer reaching us, or
      // the deck may have changed elsewhere.
      void Promise.resolve().then(() => loadOptions(cardId));
    }
  };

  const store = {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSaves: () => saves,
    /** The decks holding a card; empty while that isn't known. */
    getHoldings(cardId: string): readonly HoldingDeck[] {
      return holdings.get(cardId) ?? NO_DECKS;
    },
    /** The decks that can take a card, since its menu last opened. */
    getOptions(cardId: string): DeckOptions {
      return options.get(cardId) ?? LOADING;
    },

    /** Loads a menu's decks, last edited first. */
    openMenu(cardId: string) {
      options.set(cardId, LOADING);
      notify();
      return loadOptions(cardId);
    },

    /** Finds out which decks hold these cards, if that isn't known yet. */
    async loadHoldings(cardIds: readonly string[]) {
      const askedIn = asked;
      const missing = cardIds.filter((id) => !askedIn.has(id));
      missing.forEach((id) => askedIn.add(id));
      for (let i = 0; i < missing.length; i += HOLDINGS_PER_REQUEST) {
        const ids = missing.slice(i, i + HOLDINGS_PER_REQUEST);
        const asOf = ids.map(pressesOf);
        try {
          const { data } = await apiGet(
            `/api/decks/holdings?cardIds=${ids.map(encodeURIComponent).join(",")}`,
            DeckHoldingsResponseSchema
          );
          // Forgotten meanwhile, so a newer request has the right answer.
          if (askedIn !== asked) return;
          const found = new Map(
            data.map(({ cardId, decks }) => [cardId, decks])
          );
          ids.forEach((id, n) => {
            // A press meanwhile already changed what is on screen.
            if (asOf[n] !== pressesOf(id)) return;
            holdings.set(id, found.get(id) ?? NO_DECKS);
          });
          notify();
        } catch {
          // The buttons keep saying "Add to deck", which still works. Asked
          // again with the next cards.
          missing.slice(i).forEach((id) => askedIn.delete(id));
          return;
        }
      }
    },
    /** Decks may have changed on another page: ask again. */
    forgetHoldings() {
      asked = new Set();
    },

    /** Adds or removes one copy. `artUrl` counts only for a card that is new to
     *  the deck; null is the original art. */
    changeCopies(
      cardId: string,
      deckId: string,
      step: 1 | -1,
      artUrl: string | null
    ) {
      const deck = store
        .getOptions(cardId)
        .decks?.find(({ id }) => id === deckId);
      if (!deck || (step > 0 ? !canAddCopy(deck) : deck.copies === 0)) return;

      presses.set(cardId, pressesOf(cardId) + 1);
      show(cardId, deckId, step);
      const key = `${cardId}/${deckId}`;
      const steps = unsaved.get(key) ?? [];
      unsaved.set(key, steps);
      steps.push(step);
      if (saving.has(key)) return;
      saving.set(
        key,
        save(cardId, deck, steps, artUrl).finally(() => saving.delete(key))
      );
    },
  };
  return store;
}

/** The page's store. Only filled in the browser. */
export const cardDecksStore = createCardDecksStore();
