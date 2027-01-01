"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { XIcon } from "lucide-react";
import { ColorBadge } from "@/components/cards/color-badge";
import { DeckStatusBadge } from "@/components/decks/deck-status-badge";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  Tooltip,
  TooltipProvider,
} from "@/components/ui";
import { Spinner } from "@/components/ui/spinner";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { CARD_TOOLTIP_DELAY_MS } from "@/components/game/use-card-tooltip";
import {
  newDeckAddress,
  readWaitingCard,
  wasOpenedOver,
} from "@/lib/deck-builder/builder-address";
import { MAIN_DECK_SIZE } from "@/lib/deck-builder/validation";
import { getAllowedCopies } from "@/lib/deck-builder/leader-fit";
import type { DeckCardEntry } from "@/lib/deck-builder/state";
import { cn, stripVariantSuffix } from "@/lib/utils";
import { ArtOptions } from "./art-options";
import { CardFinder } from "./card-finder";
import { DeckColumn, focusDeckCard, type DeckSide } from "./deck-column";
import {
  deckSnapshotStorageKey,
  useDeckNavigationGuard,
  useRegisterDeckNavigationGuard,
} from "./deck-navigation-guard";
import { ImportDialog } from "./import-dialog";
import { LeaderPicker } from "./leader-picker";
import { useDeckBuilder } from "./use-deck-builder";
import { useReplacePrompt } from "./use-replace-prompt";

const SAVE_NEEDS_LEADER = "Pick a Leader to save";

/**
 * The deck builder (docs/design/CARDS-AND-DECKS-SPEC.md §10). What the right
 * column shows decides what the left one offers: cards, card backs, DON!! art
 * or DON!! backs.
 */
export function DeckBuilderDialog({
  deckId,
  onSaved,
}: {
  /** Null for a new deck. */
  deckId: string | null;
  onSaved: (deckId: string) => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [waiting] = useState(() =>
    deckId ? undefined : readWaitingCard(searchParams)
  );
  const startedFrom = waiting && newDeckAddress(waiting);
  const signIn = useRef(() => {});
  const returnFocus = useReturnFocus();
  const { askToReplace, replacePrompt } = useReplacePrompt();
  const {
    state,
    dispatch,
    status,
    retryLoad,
    totalCards,
    problems,
    brokenCardIds,
    save,
    pickLeader,
    replaceCards,
  } = useDeckBuilder({
    deckId,
    waiting,
    onSignInNeeded: useCallback(() => signIn.current(), []),
    onChangedElsewhere: askToReplace,
  });

  const { leader, cards } = state;
  const isSaved = state.id !== null;
  const [isPickingLeader, setIsPickingLeader] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [side, setSide] = useState<DeckSide>({ deck: "main", face: "front" });
  const [announcement, setAnnouncement] = useState("");

  const saveDeck = useCallback(async () => {
    const savedId = await save();
    if (savedId === null) return false;
    if (!isSaved) forgetNewDeckSnapshot(startedFrom);
    onSaved(savedId);
    return true;
  }, [save, isSaved, startedFrom, onSaved]);

  const canSave = state.isDirty && leader !== null && !state.isSaving;
  const { requestLeave, discardAndLeave } = useDeckNavigationGuard();
  const { snapshotDirtyState } = useRegisterDeckNavigationGuard(
    state.isDirty,
    state.name.trim() || "Untitled Deck",
    {
      state,
      dispatch,
      deckId: deckId ?? state.id,
      saving: { canSave, save: saveDeck },
      startedFrom,
      restoreSnapshot: status === "ready",
    }
  );

  useEffect(() => {
    signIn.current = () => {
      snapshotDirtyState();
      const here = window.location.pathname + window.location.search;
      router.push(`/login?callbackUrl=${encodeURIComponent(here)}`);
    };
  }, [router, snapshotDirtyState]);

  useEffect(() => {
    if (!state.isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pagehide", snapshotDirtyState);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", snapshotDirtyState);
    };
  }, [state.isDirty, snapshotDirtyState]);

  const close = () => {
    const savedId = deckId ?? state.id;
    if (wasOpenedOver()) window.history.back();
    else if (savedId && status !== "failed") {
      router.replace(`/decks/${savedId}`);
    } else router.replace("/decks");
  };
  const requestClose = () => {
    if (!requestLeave(close)) close();
  };

  /** How many more copies of a card the deck takes. */
  const roomFor = (card: DeckCardEntry["card"]) => {
    const number = stripVariantSuffix(card.id);
    let copies = 0;
    for (const entry of cards.values()) {
      if (stripVariantSuffix(entry.cardId) === number) copies += entry.quantity;
    }
    return Math.max(
      0,
      Math.min(getAllowedCopies(card) - copies, MAIN_DECK_SIZE - totalCards)
    );
  };
  const announceCopies = (name: string, copies: number) =>
    setAnnouncement(`${name}, ${copies} ${copies === 1 ? "copy" : "copies"}`);

  const addCopy = (card: DeckCardEntry["card"], artUrl: string | null) => {
    if (roomFor(card) === 0) return;
    dispatch({ type: "ADD_CARD", card, artUrl });
    announceCopies(card.name, (cards.get(card.id)?.quantity ?? 0) + 1);
  };
  const removeCopy = (cardId: string) => {
    const entry = cards.get(cardId);
    if (!entry) return;
    dispatch({ type: "DECREMENT_CARD", cardId });
    announceCopies(entry.card.name, entry.quantity - 1);
  };
  const setArt = (cardId: string, artUrl: string | null) =>
    dispatch({ type: "SET_ART_VARIANT", cardId, artUrl });

  const isLeaderScreen = !leader || isPickingLeader;
  const hasFinder = side.deck === "main" && side.face === "front";
  const hasStarted = leader !== null || totalCards > 0;

  return (
    <TooltipProvider delayDuration={CARD_TOOLTIP_DELAY_MS}>
      <Dialog open onOpenChange={(open) => !open && requestClose()}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // Otherwise the deck name is selected and one key replaces it.
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={returnFocus}
          onInteractOutside={(event) => {
            const at = event.detail.originalEvent.target;
            // A message on top of the builder is not a way out of it.
            if (at instanceof Element && at.closest("[data-sonner-toaster]")) {
              event.preventDefault();
            }
          }}
          className="bg-background xl:border-border-strong flex h-dvh max-h-none max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:max-w-none xl:h-[calc(100dvh-4rem)] xl:w-[calc(100vw-4rem)] xl:max-w-344 xl:rounded-lg xl:border"
        >
          <DialogTitle className="sr-only">Deck builder</DialogTitle>
          <p role="status" className="sr-only">
            {announcement}
          </p>

          <header className="bg-card border-border flex h-18 shrink-0 items-center gap-4 border-b px-6">
            {status === "ready" && (
              <>
                {leader && (
                  <button
                    type="button"
                    aria-label={`Change Leader, now ${leader.name}`}
                    disabled={side.face === "back"}
                    onClick={() => setIsPickingLeader(true)}
                    className="focus-visible:outline-border-focus rounded-card aspect-card w-9 shrink-0 cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={state.leaderArtUrl ?? leader.imageUrl}
                      alt=""
                      className="size-full object-cover"
                    />
                  </button>
                )}
                <input
                  type="text"
                  aria-label="Deck name"
                  autoComplete="off"
                  spellCheck={false}
                  value={state.name}
                  onChange={(event) =>
                    dispatch({ type: "SET_NAME", name: event.target.value })
                  }
                  onBlur={() => {
                    if (state.name.trim() === "") {
                      dispatch({ type: "SET_NAME", name: "Untitled Deck" });
                    }
                  }}
                  className="hover:border-border-strong focus-visible:outline-border-focus h-10 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-xl font-semibold focus-visible:outline-2"
                />
                <div className="flex shrink-0 items-center gap-2">
                  {leader?.color.map((color) => (
                    <ColorBadge key={color} color={color} />
                  ))}
                  {hasStarted && (
                    <DeckStatusBadge
                      totalCards={totalCards}
                      problems={problems}
                      onCardSelect={(cardId) => {
                        setIsPickingLeader(false);
                        setSide({ deck: "main", face: "front" });
                        requestAnimationFrame(() => focusDeckCard(cardId));
                      }}
                    />
                  )}
                </div>
              </>
            )}
            <DialogClose asChild>
              <Button
                variant="ghost"
                size="icon-md"
                aria-label="Close"
                className="ml-auto"
              >
                <XIcon />
              </Button>
            </DialogClose>
          </header>

          <div className="relative min-h-0 flex-1">
            {status === "loading" && (
              <div className="flex h-full items-center justify-center">
                <Spinner aria-label="Loading deck" />
              </div>
            )}
            {status === "failed" && (
              <div className="flex h-full flex-col items-center justify-center gap-4">
                <p className="text-xl font-semibold">
                  Couldn&rsquo;t load that deck.
                </p>
                <div className="flex gap-3">
                  <Button size="md" elevation="flat" onClick={retryLoad}>
                    Try again
                  </Button>
                  <Button size="md" elevation="flat" onClick={requestClose}>
                    Close
                  </Button>
                </div>
              </div>
            )}
            {status === "ready" && isLeaderScreen && (
              <LeaderPicker
                currentId={leader?.id ?? null}
                currentArtUrl={state.leaderArtUrl}
                onPick={(next, artUrl) => {
                  pickLeader(next, artUrl);
                  setIsPickingLeader(false);
                }}
                onCurrentArt={(artUrl) =>
                  dispatch({ type: "SET_LEADER_ART", artUrl })
                }
                onBack={leader ? () => setIsPickingLeader(false) : undefined}
                onImport={() => setIsImporting(true)}
              />
            )}
            {status === "ready" && leader && (
              // Kept while another screen covers it, with its search, filters
              // and scroll position.
              <div
                className={cn(
                  "flex h-full flex-col xl:flex-row",
                  isLeaderScreen && "invisible absolute inset-0"
                )}
              >
                <section
                  aria-label={hasFinder ? "Find cards" : "Choose art"}
                  className="relative min-h-0 min-w-0 flex-1"
                >
                  <CardFinder
                    leader={leader}
                    cards={cards}
                    roomFor={roomFor}
                    onAdd={addCopy}
                    onRemove={removeCopy}
                    onSetArt={setArt}
                    className={cn(!hasFinder && "invisible absolute inset-0")}
                  />
                  {!hasFinder && (
                    <ArtOptions side={side} state={state} dispatch={dispatch} />
                  )}
                </section>
                <DeckColumn
                  leader={leader}
                  state={state}
                  side={side}
                  onSideChange={setSide}
                  brokenCardIds={brokenCardIds}
                  roomFor={roomFor}
                  onAdd={addCopy}
                  onRemove={removeCopy}
                  onChangeLeader={() => setIsPickingLeader(true)}
                  onImport={() => setIsImporting(true)}
                />
              </div>
            )}
          </div>

          <footer className="bg-card border-border flex h-18 shrink-0 items-center justify-end gap-3 border-t px-6">
            <Button
              size="md"
              elevation="flat"
              disabled={
                state.isSaving ||
                ((deckId !== null || isSaved) && !state.isDirty)
              }
              onClick={() => discardAndLeave(close)}
            >
              Discard
            </Button>
            <SaveButton
              isSaving={state.isSaving}
              canSave={canSave}
              needsLeader={status === "ready" && !leader}
              onSave={() => void saveDeck()}
            />
          </footer>

          {isImporting && (
            <ImportDialog
              replaces={totalCards > 0}
              onClose={() => setIsImporting(false)}
              onImport={(nextLeader, entries) => {
                replaceCards(nextLeader, entries);
                setIsImporting(false);
                setIsPickingLeader(false);
                setSide({ deck: "main", face: "front" });
              }}
            />
          )}
          {replacePrompt}
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}

function SaveButton({
  isSaving,
  canSave,
  needsLeader,
  onSave,
}: {
  isSaving: boolean;
  canSave: boolean;
  needsLeader: boolean;
  onSave: () => void;
}) {
  const button = (
    <Button
      variant="gold"
      size="md"
      elevation="flat"
      // Off, but reachable, so that its reason can be read.
      aria-disabled={needsLeader || undefined}
      disabled={!needsLeader && !canSave}
      onClick={() => canSave && onSave()}
      className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
    >
      {isSaving ? "Saving…" : "Save"}
    </Button>
  );
  return needsLeader ? (
    <Tooltip content={SAVE_NEEDS_LEADER} side="top">
      {button}
    </Tooltip>
  ) : (
    button
  );
}

/** Once saved, the deck has its own address and must not come back as new. */
function forgetNewDeckSnapshot(startedFrom?: string) {
  try {
    window.sessionStorage.removeItem(deckSnapshotStorageKey(null, startedFrom));
  } catch {
    // Storage can be unavailable in hardened/private browser contexts.
  }
}
