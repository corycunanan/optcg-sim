/**
 * Deck Builder State Types
 */

import { createLeaderFit, getAllowedCopies } from "@/lib/deck-builder/leader-fit";
import { getDeckCardCopyLimit } from "@/lib/deck-builder/validation";

export interface TestDeckOrder {
  life: string[]; // cardIds, length = leader's life value
  hand: string[]; // cardIds, length = 5
}

export interface DeckCardEntry {
  cardId: string;
  quantity: number;
  selectedArtUrl: string | null; // Custom art variant URL (null = use base)
  card: {
    id: string;
    name: string;
    color: string[];
    type: string;
    cost: number | null;
    power: number | null;
    counter: number | null;
    life: number | null;
    imageUrl: string;
    banStatus: string;
    blockNumber: number;
    traits: string[];
    attribute: string[];
    effectText: string;
    triggerText: string | null;
    rarity: string;
    originSet: string;
    effectSchema?: unknown | null;
  };
}

export interface DeckLeaderEntry {
  id: string;
  name: string;
  color: string[];
  type: string;
  life: number | null;
  power: number | null;
  imageUrl: string;
  traits: string[];
  effectText: string;
  attribute: string[];
  effectSchema?: unknown | null;
}

export interface DeckBuilderState {
  id: string | null; // null = new unsaved deck
  name: string;
  format: string;
  leader: DeckLeaderEntry | null;
  leaderArtUrl: string | null; // null = the Leader's original art
  cards: Map<string, DeckCardEntry>;
  sleeveUrl: string | null;
  donArtUrl: string | null;
  donBackUrl: string | null;
  testOrder: TestDeckOrder | null;
  isDirty: boolean;
  isSaving: boolean;
  editRevision: number;
  saveRevision: number | null;
  lastSavedAt: Date | null;
}

export type DeckBuilderAction =
  | { type: "SET_NAME"; name: string }
  | { type: "SET_FORMAT"; format: string }
  | { type: "SET_LEADER"; leader: DeckLeaderEntry }
  /** Sets the Leader and takes out the cards it can't use. */
  | { type: "PICK_LEADER"; leader: DeckLeaderEntry; artUrl: string | null }
  | { type: "SET_LEADER_ART"; artUrl: string | null }
  | { type: "REMOVE_LEADER" }
  /** `artUrl` is used only when the card is new to the deck. */
  | { type: "ADD_CARD"; card: DeckCardEntry["card"]; artUrl?: string | null }
  | { type: "REMOVE_CARD"; cardId: string }
  | { type: "SET_QUANTITY"; cardId: string; quantity: number }
  | { type: "INCREMENT_CARD"; cardId: string }
  | { type: "DECREMENT_CARD"; cardId: string }
  | { type: "SET_ART_VARIANT"; cardId: string; artUrl: string | null }
  | { type: "CLEAR_DECK" }
  | {
      type: "LOAD_DECK";
      state: Omit<
        DeckBuilderState,
        "isDirty" | "isSaving" | "editRevision" | "saveRevision"
      >;
    }
  | {
      type: "IMPORT_CARDS";
      leader: DeckLeaderEntry | null;
      cards: DeckCardEntry[];
    }
  /** Replaces the main deck, where IMPORT_CARDS adds to it. */
  | {
      type: "REPLACE_CARDS";
      leader: DeckLeaderEntry | null;
      cards: DeckCardEntry[];
    }
  | { type: "SAVE_START" }
  | { type: "SAVE_SUCCESS"; id: string }
  | { type: "SAVE_ERROR" }
  | { type: "MARK_CLEAN" }
  | { type: "RESTORE_SNAPSHOT"; state: DeckBuilderState }
  | { type: "SET_SLEEVE"; sleeveUrl: string | null }
  | { type: "SET_DON_ART"; donArtUrl: string | null }
  | { type: "SET_DON_BACK"; donBackUrl: string | null }
  | { type: "SET_TEST_ORDER"; testOrder: TestDeckOrder | null };

export function createInitialState(): DeckBuilderState {
  return {
    id: null,
    name: "Untitled Deck",
    format: "Standard",
    leader: null,
    leaderArtUrl: null,
    cards: new Map(),
    sleeveUrl: null,
    donArtUrl: null,
    donBackUrl: null,
    testOrder: null,
    isDirty: false,
    isSaving: false,
    editRevision: 0,
    saveRevision: null,
    lastSavedAt: null,
  };
}

function markDirty(state: DeckBuilderState) {
  return {
    isDirty: true as const,
    editRevision: state.editRevision + 1,
  };
}

/** Clear testOrder when deck composition changes (returns partial state update or empty object) */
function clearTestOrder(
  state: DeckBuilderState
): { testOrder: null } | Record<string, never> {
  return state.testOrder !== null ? { testOrder: null } : {};
}

function keepUsableCards(
  leader: DeckLeaderEntry,
  cards: Map<string, DeckCardEntry>
): Map<string, DeckCardEntry> {
  const fits = createLeaderFit(leader);
  return new Map([...cards].filter(([, entry]) => fits(entry.card)));
}

/** A new Leader starts on its original art. */
function artForLeader(
  state: DeckBuilderState,
  leader: DeckLeaderEntry
): string | null {
  return leader.id === state.leader?.id ? state.leaderArtUrl : null;
}

/** Write `entry` with its quantity clamped to the card's copy limit. */
function setClampedQuantity(
  cards: Map<string, DeckCardEntry>,
  entry: DeckCardEntry,
  quantity: number
): void {
  cards.set(entry.cardId, {
    ...entry,
    quantity: Math.min(quantity, getDeckCardCopyLimit(entry.card)),
  });
}

export function deckBuilderReducer(
  state: DeckBuilderState,
  action: DeckBuilderAction
): DeckBuilderState {
  switch (action.type) {
    case "SET_NAME":
      return { ...state, name: action.name, ...markDirty(state) };

    case "SET_FORMAT":
      return { ...state, format: action.format, ...markDirty(state) };

    case "SET_LEADER":
      return {
        ...state,
        leader: action.leader,
        leaderArtUrl: artForLeader(state, action.leader),
        ...clearTestOrder(state),
        ...markDirty(state),
      };

    case "PICK_LEADER": {
      const { leader, artUrl } = action;
      if (leader.id === state.leader?.id) {
        return deckBuilderReducer(state, { type: "SET_LEADER_ART", artUrl });
      }
      return {
        ...state,
        leader,
        leaderArtUrl: artUrl,
        cards: keepUsableCards(leader, state.cards),
        ...clearTestOrder(state),
        ...markDirty(state),
      };
    }

    case "SET_LEADER_ART":
      if (action.artUrl === state.leaderArtUrl) return state;
      return { ...state, leaderArtUrl: action.artUrl, ...markDirty(state) };

    case "REMOVE_LEADER":
      return {
        ...state,
        leader: null,
        leaderArtUrl: null,
        ...clearTestOrder(state),
        ...markDirty(state),
      };

    case "ADD_CARD": {
      const newCards = new Map(state.cards);
      const existing = newCards.get(action.card.id);
      if (existing) {
        setClampedQuantity(newCards, existing, existing.quantity + 1);
      } else {
        newCards.set(action.card.id, {
          cardId: action.card.id,
          quantity: 1,
          selectedArtUrl: action.artUrl ?? null,
          card: action.card,
        });
      }
      return {
        ...state,
        cards: newCards,
        ...clearTestOrder(state),
        ...markDirty(state),
      };
    }

    case "REMOVE_CARD": {
      const newCards = new Map(state.cards);
      newCards.delete(action.cardId);
      return {
        ...state,
        cards: newCards,
        ...clearTestOrder(state),
        ...markDirty(state),
      };
    }

    case "SET_QUANTITY": {
      const newCards = new Map(state.cards);
      const entry = newCards.get(action.cardId);
      if (entry) {
        if (action.quantity <= 0) {
          newCards.delete(action.cardId);
        } else {
          setClampedQuantity(newCards, entry, action.quantity);
        }
      }
      return {
        ...state,
        cards: newCards,
        ...clearTestOrder(state),
        ...markDirty(state),
      };
    }

    case "INCREMENT_CARD": {
      const newCards = new Map(state.cards);
      const entry = newCards.get(action.cardId);
      if (entry) {
        setClampedQuantity(newCards, entry, entry.quantity + 1);
      }
      return {
        ...state,
        cards: newCards,
        ...clearTestOrder(state),
        ...markDirty(state),
      };
    }

    case "DECREMENT_CARD": {
      const newCards = new Map(state.cards);
      const entry = newCards.get(action.cardId);
      if (entry) {
        if (entry.quantity <= 1) {
          newCards.delete(action.cardId);
        } else {
          newCards.set(action.cardId, {
            ...entry,
            quantity: entry.quantity - 1,
          });
        }
      }
      return {
        ...state,
        cards: newCards,
        ...clearTestOrder(state),
        ...markDirty(state),
      };
    }

    case "SET_ART_VARIANT": {
      const newCards = new Map(state.cards);
      const entry = newCards.get(action.cardId);
      if (entry) {
        newCards.set(action.cardId, {
          ...entry,
          selectedArtUrl: action.artUrl,
        });
      }
      return { ...state, cards: newCards, ...markDirty(state) };
    }

    case "CLEAR_DECK":
      return {
        ...state,
        leader: null,
        leaderArtUrl: null,
        cards: new Map(),
        sleeveUrl: state.sleeveUrl,
        donArtUrl: state.donArtUrl,
        donBackUrl: state.donBackUrl,
        testOrder: null,
        ...markDirty(state),
      };

    case "LOAD_DECK": {
      return {
        ...action.state,
        cards:
          action.state.cards instanceof Map
            ? action.state.cards
            : new Map(Object.entries(action.state.cards)),
        isDirty: false,
        isSaving: false,
        editRevision: 0,
        saveRevision: null,
      };
    }

    case "IMPORT_CARDS": {
      const newCards = new Map(state.cards);
      for (const entry of action.cards) {
        const existing = newCards.get(entry.cardId);
        if (existing) {
          setClampedQuantity(
            newCards,
            existing,
            existing.quantity + entry.quantity
          );
        } else {
          setClampedQuantity(
            newCards,
            { ...entry, selectedArtUrl: entry.selectedArtUrl ?? null },
            entry.quantity
          );
        }
      }
      return {
        ...state,
        leader: action.leader ?? state.leader,
        leaderArtUrl: action.leader
          ? artForLeader(state, action.leader)
          : state.leaderArtUrl,
        cards: newCards,
        ...clearTestOrder(state),
        ...markDirty(state),
      };
    }

    case "REPLACE_CARDS": {
      const leader = action.leader ?? state.leader;
      const cards = new Map<string, DeckCardEntry>();
      for (const entry of action.cards) {
        const listed = cards.get(entry.cardId)?.quantity ?? 0;
        const quantity = listed + entry.quantity;
        cards.set(entry.cardId, {
          ...entry,
          quantity: Math.min(quantity, getAllowedCopies(entry.card)),
        });
      }
      return {
        ...state,
        leader,
        leaderArtUrl: leader ? artForLeader(state, leader) : null,
        cards: leader ? keepUsableCards(leader, cards) : cards,
        ...clearTestOrder(state),
        ...markDirty(state),
      };
    }

    case "SAVE_START":
      return {
        ...state,
        isSaving: true,
        saveRevision: state.editRevision,
      };

    case "SAVE_SUCCESS": {
      const savedLatestRevision = state.saveRevision === state.editRevision;
      return {
        ...state,
        id: action.id,
        isSaving: false,
        isDirty: savedLatestRevision ? false : state.isDirty,
        saveRevision: null,
        lastSavedAt: new Date(),
      };
    }

    case "SAVE_ERROR":
      return { ...state, isSaving: false, saveRevision: null };

    case "MARK_CLEAN":
      return { ...state, isDirty: false, saveRevision: null };

    case "RESTORE_SNAPSHOT":
      return {
        ...action.state,
        cards: new Map(action.state.cards),
        // Snapshots saved before these fields existed have none.
        leaderArtUrl: action.state.leaderArtUrl ?? null,
        donBackUrl: action.state.donBackUrl ?? null,
        isDirty: true,
        isSaving: false,
        saveRevision: null,
      };

    case "SET_SLEEVE":
      return { ...state, sleeveUrl: action.sleeveUrl, ...markDirty(state) };

    case "SET_DON_ART":
      return { ...state, donArtUrl: action.donArtUrl, ...markDirty(state) };

    case "SET_DON_BACK":
      return { ...state, donBackUrl: action.donBackUrl, ...markDirty(state) };

    case "SET_TEST_ORDER":
      return { ...state, testOrder: action.testOrder, ...markDirty(state) };

    default:
      return state;
  }
}

interface SerializedDeckBuilderState extends Omit<
  DeckBuilderState,
  "cards" | "lastSavedAt"
> {
  cards: [string, DeckCardEntry][];
  lastSavedAt: string | null;
}

interface DeckBuilderSnapshot {
  version: 1;
  state: SerializedDeckBuilderState;
}

export function serializeDeckBuilderState(state: DeckBuilderState): string {
  const serialized: SerializedDeckBuilderState = {
    ...state,
    cards: Array.from(state.cards.entries()),
    lastSavedAt: state.lastSavedAt?.toISOString() ?? null,
  };
  return JSON.stringify({
    version: 1,
    state: serialized,
  } satisfies DeckBuilderSnapshot);
}

export function deserializeDeckBuilderState(
  serialized: string
): DeckBuilderState | null {
  try {
    const snapshot = JSON.parse(serialized) as Partial<DeckBuilderSnapshot>;
    if (snapshot.version !== 1 || !snapshot.state) return null;
    const state = snapshot.state;
    if (
      !Array.isArray(state.cards) ||
      typeof state.name !== "string" ||
      typeof state.format !== "string" ||
      typeof state.isDirty !== "boolean" ||
      typeof state.editRevision !== "number"
    ) {
      return null;
    }

    return {
      ...(state as SerializedDeckBuilderState),
      cards: new Map(state.cards),
      lastSavedAt: state.lastSavedAt ? new Date(state.lastSavedAt) : null,
      isSaving: false,
      saveRevision: null,
    };
  } catch {
    return null;
  }
}
