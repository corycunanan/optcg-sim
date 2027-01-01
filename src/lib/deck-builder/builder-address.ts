/**
 * Where the deck builder dialog lives. It has its own address but opens over
 * the page it was opened from (docs/design/CARDS-AND-DECKS-SPEC.md §10.1).
 */

// OPT-1161 moves these to /decks/new and /decks/[id]/edit.
const NEW_PATH = "/preview/deck-builder/new";
const EDIT_PATH = /^\/preview\/deck-builder\/([^/]+)$/;

/** A card that waits in a new deck until its Leader is picked. */
export interface WaitingCard {
  cardId: string;
  /** Which of the card's art variants; none is the original art. */
  artId?: string;
  deckName?: string;
}

export function newDeckAddress(waiting?: WaitingCard): string {
  if (!waiting) return NEW_PATH;
  const params = new URLSearchParams({ card: waiting.cardId });
  if (waiting.artId) params.set("art", waiting.artId);
  if (waiting.deckName) params.set("name", waiting.deckName);
  return `${NEW_PATH}?${params}`;
}

export function editDeckAddress(deckId: string): string {
  return `/preview/deck-builder/${encodeURIComponent(deckId)}`;
}

/** Which deck an address builds: null is a new one, undefined is none. */
export function parseBuilderAddress(
  pathname: string
): { deckId: string | null } | undefined {
  if (pathname === NEW_PATH) return { deckId: null };
  const [, id] = EDIT_PATH.exec(pathname) ?? [];
  return id ? { deckId: decodeURIComponent(id) } : undefined;
}

export function readWaitingCard(
  params: Pick<URLSearchParams, "get">
): WaitingCard | undefined {
  const cardId = params.get("card");
  if (!cardId) return undefined;
  return {
    cardId,
    artId: params.get("art") ?? undefined,
    deckName: params.get("name") ?? undefined,
  };
}

/** Marks a history entry as opened from the page behind the dialog. */
const OPENED_OVER = "deckBuilderOpenedOver";

/** Opens the builder over the current page, which stays as it is. */
export function openDeckBuilder(address: string): void {
  window.history.pushState({ [OPENED_OVER]: true }, "", address);
}

/** Gives the open builder its address once a new deck has an id. */
export function moveDeckBuilder(deckId: string): void {
  window.history.replaceState(
    { [OPENED_OVER]: wasOpenedOver() },
    "",
    editDeckAddress(deckId)
  );
}

export function wasOpenedOver(): boolean {
  const state: unknown = window.history.state;
  return (
    typeof state === "object" &&
    state !== null &&
    (state as Record<string, unknown>)[OPENED_OVER] === true
  );
}
