"use client";

import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { toast } from "sonner";
import { ApiError, apiGet, apiPatch, apiPost } from "@/lib/api-client";
import type { WaitingCard } from "@/lib/deck-builder/builder-address";
import { describeDeckProblems } from "@/lib/deck-builder/deck-problems";
import { countUnusableCopies } from "@/lib/deck-builder/leader-fit";
import {
  createInitialState,
  deckBuilderReducer,
  type DeckBuilderState,
  type DeckCardEntry,
  type DeckLeaderEntry,
} from "@/lib/deck-builder/state";
import { validateDeck } from "@/lib/deck-builder/validation";
import {
  CardDetailResponseSchema,
  DeckDetailResponseSchema,
  SaveDeckResponseSchema,
} from "@/lib/validators/cards";

const UNTITLED = "Untitled Deck";
/** Bottom right, where messages go otherwise, is where Save is. */
const TOAST = { position: "bottom-center" } as const;

type LoadedDeck = Parameters<typeof deckBuilderReducer>[1] & {
  type: "LOAD_DECK";
};

async function fetchDeck(deckId: string): Promise<LoadedDeck["state"]> {
  const { data } = await apiGet(
    `/api/decks/${encodeURIComponent(deckId)}`,
    DeckDetailResponseSchema
  );
  return {
    id: data.id,
    name: data.name,
    format: data.format ?? "Standard",
    leader: data.leader,
    leaderArtUrl: data.leaderArtUrl,
    cards: new Map(
      data.cards.map(({ cardId, quantity, selectedArtUrl, card }) => [
        cardId,
        { cardId, quantity, selectedArtUrl, card },
      ])
    ),
    sleeveUrl: data.sleeveUrl,
    donArtUrl: data.donArtUrl,
    donBackUrl: data.donBackUrl ?? null,
    testOrder: data.testOrder,
    lastSavedAt: new Date(data.updatedAt),
  };
}

/** A new deck with one card in it already, waiting for its Leader. */
async function fetchWaitingDeck(
  waiting: WaitingCard
): Promise<LoadedDeck["state"]> {
  const { data: card } = await apiGet(
    `/api/cards/${encodeURIComponent(waiting.cardId)}`,
    CardDetailResponseSchema
  );
  const artUrl =
    card.artVariants.find((art) => art.id === waiting.artId)?.imageUrl ?? null;
  const isLeader = card.type === "Leader";
  return {
    ...createInitialState(),
    name: waiting.deckName ?? UNTITLED,
    leader: isLeader ? card : null,
    leaderArtUrl: isLeader ? artUrl : null,
    cards: new Map<string, DeckCardEntry>(
      isLeader
        ? []
        : [
            [
              card.id,
              { cardId: card.id, quantity: 1, selectedArtUrl: artUrl, card },
            ],
          ]
    ),
  };
}

function toPayload(state: DeckBuilderState, leaderId: string) {
  return {
    name: state.name.trim() || UNTITLED,
    leaderId,
    leaderArtUrl: state.leaderArtUrl,
    sleeveUrl: state.sleeveUrl,
    donArtUrl: state.donArtUrl,
    donBackUrl: state.donBackUrl,
    testOrder: state.testOrder,
    format: state.format,
    cards: [...state.cards.values()].map(
      ({ cardId, quantity, selectedArtUrl }) => ({
        cardId,
        quantity,
        selectedArtUrl,
      })
    ),
  };
}

/** Says which cards a new Leader takes out of the deck, if any. */
function announceRemovals(
  leader: DeckLeaderEntry,
  cards: ReadonlyMap<string, DeckCardEntry>,
  hadLeader: boolean
) {
  const copies = countUnusableCopies(leader, cards.values());
  if (copies === 0) return;
  const [only] = cards.values();
  if (!hadLeader && cards.size === 1) {
    toast.info(
      `${only.card.name} was left out. ${leader.name} can't use it.`,
      TOAST
    );
    return;
  }
  toast.info(
    `Removed ${copies} ${copies === 1 ? "card" : "cards"} ${leader.name} can't use.`,
    TOAST
  );
}

/**
 * The deck being built: loading, editing, checking and saving it. The rules of
 * each edit are in `lib/deck-builder/state.ts`.
 */
export function useDeckBuilder({
  deckId,
  waiting,
  onSignInNeeded,
  onChangedElsewhere,
}: {
  /** Null for a new deck. */
  deckId: string | null;
  waiting?: WaitingCard;
  onSignInNeeded: () => void;
  /** The saved deck is newer than the one that was opened. Whether to replace
   *  it with this one. */
  onChangedElsewhere: (deckName: string) => Promise<boolean>;
}) {
  const [state, dispatch] = useReducer(
    deckBuilderReducer,
    undefined,
    createInitialState
  );
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    deckId || waiting ? "loading" : "ready"
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    const loading = deckId
      ? fetchDeck(deckId)
      : waiting && fetchWaitingDeck(waiting);
    loading?.then(
      (deck) => {
        if (!isCurrent) return;
        dispatch({ type: "LOAD_DECK", state: deck });
        setStatus("ready");
      },
      () => {
        if (isCurrent) setStatus("failed");
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [deckId, waiting, attempt]);

  const { leader, cards } = state;
  const validation = useMemo(
    () => validateDeck(leader, [...cards.values()]),
    [leader, cards]
  );
  const problems = useMemo(
    () =>
      describeDeckProblems(validation, { leader, cards: [...cards.values()] }),
    [validation, leader, cards]
  );
  const brokenCardIds = useMemo(
    () =>
      new Set(
        validation.results
          .filter((result) => !result.passed && result.severity === "error")
          .flatMap((result) => result.cardIds ?? [])
      ),
    [validation]
  );

  /** Saves the deck and gives its id, or null when it wasn't saved. */
  const save = useCallback(async (): Promise<string | null> => {
    if (!state.leader || state.isSaving) return null;
    dispatch({ type: "SAVE_START" });
    try {
      const payload = toPayload(state, state.leader.id);
      const update = (openedAt?: Date | null) =>
        apiPatch(
          `/api/decks/${state.id}`,
          { ...payload, baseUpdatedAt: openedAt?.toISOString() },
          SaveDeckResponseSchema
        );
      let saved;
      if (!state.id) {
        saved = await apiPost("/api/decks", payload, SaveDeckResponseSchema);
      } else {
        try {
          saved = await update(state.lastSavedAt);
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 409) throw error;
          if (!(await onChangedElsewhere(payload.name))) {
            dispatch({ type: "SAVE_ERROR" });
            return null;
          }
          saved = await update();
        }
      }
      const { data } = saved;
      dispatch({
        type: "SAVE_SUCCESS",
        id: data.id,
        savedAt: data.updatedAt ? new Date(data.updatedAt) : null,
      });
      return data.id;
    } catch (error) {
      dispatch({ type: "SAVE_ERROR" });
      if (error instanceof ApiError && error.status === 401) {
        toast.error("Sign in again to save. Your changes are still here.", {
          ...TOAST,
          action: { label: "Sign in", onClick: onSignInNeeded },
        });
      } else {
        toast.error(
          error instanceof ApiError
            ? `Save failed: ${error.message}`
            : "Save failed. Your changes are still here — try again.",
          TOAST
        );
      }
      return null;
    }
  }, [state, onSignInNeeded, onChangedElsewhere]);

  const pickLeader = useCallback(
    (next: DeckLeaderEntry, artUrl: string | null) => {
      if (next.id !== leader?.id) {
        announceRemovals(next, cards, leader !== null);
      }
      dispatch({ type: "PICK_LEADER", leader: next, artUrl });
    },
    [leader, cards]
  );

  const replaceCards = useCallback(
    (nextLeader: DeckLeaderEntry | null, entries: DeckCardEntry[]) => {
      const usedBy = nextLeader ?? leader;
      if (usedBy) {
        announceRemovals(
          usedBy,
          new Map(entries.map((entry) => [entry.cardId, entry])),
          true
        );
      }
      dispatch({ type: "REPLACE_CARDS", leader: nextLeader, cards: entries });
    },
    [leader]
  );

  return {
    state,
    dispatch,
    status,
    retryLoad: useCallback(() => {
      setStatus("loading");
      setAttempt((n) => n + 1);
    }, []),
    totalCards: validation.stats.totalCards,
    problems,
    brokenCardIds,
    save,
    pickLeader,
    replaceCards,
  };
}
