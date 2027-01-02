/**
 * OPT-1179: durable storage for the undo journal. The index lives under one
 * key and each snapshot under its own, so a long turn never approaches the
 * per-value limit (UNDO-SPEC §8.4). Snapshots are written and read through
 * the same persisted-state codec as the live game state.
 */

import type { GameState } from "../types.js";
import { toPersistedGameState } from "./game-state-schema.js";
import { compactGameStateEventLog } from "./history.js";
import {
  SESSION_VALUE_HARD_LIMIT_BYTES,
  convertPersistedGameState,
  promoteGameStateForWriter,
} from "./persistence.js";
import { newUndoJournal, type UndoJournalIndex } from "./undo-journal.js";

export const UNDO_JOURNAL_STORAGE_KEY = "session:undo-journal";
export const undoSnapshotStorageKey = (seq: number) => `session:undo-snapshot:${seq}`;

export interface UndoStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(keys: string[]): Promise<number>;
}

function isJournal(value: unknown): value is UndoJournalIndex {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { version?: unknown }).version === 1 &&
    Array.isArray((value as { entries?: unknown }).entries)
  );
}

export class UndoStore {
  constructor(private readonly storage: UndoStorage) {}

  /** The saved index, or null for a game saved before undo modes. */
  async loadJournal(): Promise<UndoJournalIndex | null> {
    const raw = await this.storage.get<unknown>(UNDO_JOURNAL_STORAGE_KEY);
    if (raw === undefined) return null;
    if (!isJournal(raw)) throw new Error("Stored undo journal is invalid");
    return raw;
  }

  async loadSnapshot(seq: number): Promise<GameState> {
    const raw = await this.storage.get<unknown>(undoSnapshotStorageKey(seq));
    if (raw === undefined) throw new Error(`Undo snapshot ${seq} is missing`);
    const location = `undoSnapshot[${seq}]`;
    return promoteGameStateForWriter(convertPersistedGameState(raw, location), location);
  }

  /** Writes the index, plus a new snapshot when a step was recorded. */
  async save(
    journal: UndoJournalIndex,
    snapshot?: { seq: number; state: GameState },
    removedSeqs: readonly number[] = [],
  ): Promise<void> {
    const entries: Record<string, unknown> = { [UNDO_JOURNAL_STORAGE_KEY]: journal };
    if (snapshot) {
      const persisted = toPersistedGameState(compactGameStateEventLog(snapshot.state).state);
      if (JSON.stringify(persisted).length > SESSION_VALUE_HARD_LIMIT_BYTES) {
        throw new Error("Undo snapshot exceeds the storage value limit");
      }
      entries[undoSnapshotStorageKey(snapshot.seq)] = persisted;
    }
    await this.storage.put(entries);
    if (removedSeqs.length > 0) await this.storage.delete(removedSeqs.map(undoSnapshotStorageKey));
  }

  async initialize(mode: UndoJournalIndex["mode"]): Promise<UndoJournalIndex> {
    const journal = newUndoJournal(mode);
    await this.save(journal);
    return journal;
  }
}
