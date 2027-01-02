/**
 * OPT-1179: runs the undo modes of docs/design/UNDO-SPEC.md for a
 * GameSession. It records each accepted step, answers UNDO and the undo
 * request actions, and builds each player's undo view. LEGACY games leave
 * all of this to the coordinator's one-step undo.
 */

import type {
  CardData,
  GameAction,
  GameState,
  LobbyMode,
  UndoMode,
  UndoView,
} from "../types.js";
import { emitEvent } from "../engine/events.js";
import { diffUndoMoves } from "./undo-moves.js";
import {
  isUndoableStep,
  newUndoJournal,
  popUndoStep,
  recordUndoStep,
  restoreUndoSnapshot,
  undoLineReason,
  undoStepLabel,
  undoViewFor,
  type UndoJournalIndex,
} from "./undo-journal.js";
import type { UndoStore } from "./undo-store.js";

/** The client capability a player's socket URL names to answer requests. */
export const UNDO_REQUEST_CAPABILITY = "undo-request";

export function clientSupportsUndoRequests(url: URL): boolean {
  return (url.searchParams.get("caps") ?? "").split(",").includes(UNDO_REQUEST_CAPABILITY);
}

const UNDO_ACTIONS: ReadonlySet<GameAction["type"]> = new Set([
  "UNDO",
  "UNDO_REQUEST",
  "UNDO_REQUEST_CANCEL",
  "UNDO_RESPONSE",
]);

export interface UndoHost {
  state(): GameState | null;
  cardDb(): Map<string, CardData> | null;
  lobbyMode(): LobbyMode;
  /** The coordinator's one-step undo, for LEGACY games. */
  legacyCanUndo(player: 0 | 1): boolean;
  /** A player is away and the game is paused. */
  paused(player: 0 | 1): boolean;
  /** Saves `state` as the live game state; throws when it cannot. */
  commit(state: GameState): Promise<void>;
  /** Sends every player a fresh state (with its undo view) and any prompt. */
  publish(): void;
  reject(ws: WebSocket, action: GameAction, reason: string): void;
}

export class UndoController {
  private journal: UndoJournalIndex = newUndoJournal("LEGACY");

  constructor(
    private readonly store: UndoStore,
    private readonly host: UndoHost,
  ) {}

  get mode(): UndoMode {
    return this.journal.mode;
  }

  async initialize(mode: UndoMode): Promise<void> {
    this.journal = await this.store.initialize(mode);
  }

  async load(): Promise<void> {
    this.journal = (await this.store.loadJournal()) ?? newUndoJournal("LEGACY");
  }

  /**
   * How GameSession routes an action: "handle" sends it here, a string
   * rejects it, null lets it through. While a request waits, only Concede
   * and the request's own answers go through (§5).
   */
  route(action: GameAction): "handle" | string | null {
    if (UNDO_ACTIONS.has(action.type)) {
      if (this.journal.mode !== "LEGACY") return "handle";
      return action.type === "UNDO" ? null : "Undo requests are off in this game";
    }
    if (this.journal.request && action.type !== "CONCEDE") {
      return "Waiting for an answer to the undo request";
    }
    return null;
  }

  view(player: 0 | 1): UndoView | undefined {
    const state = this.host.state();
    if (!state) return undefined;
    return undoViewFor(this.journal, state, player, {
      lobbyMode: this.host.lobbyMode(),
      paused: this.host.paused(player),
      legacyCanUndo: this.host.legacyCanUndo(player),
    });
  }

  async setClientSupport(player: 0 | 1, supported: boolean): Promise<void> {
    if (this.journal.mode === "LEGACY" || this.journal.clientSupport[player] === supported) return;
    const clientSupport: [boolean, boolean] = [...this.journal.clientSupport];
    clientSupport[player] = supported;
    // An older client cannot answer a pending request, so it is withdrawn.
    const request = supported ? this.journal.request : null;
    await this.saveJournal({ ...this.journal, clientSupport, request });
  }

  /** Records an accepted step, or clears the journal once the game is over. */
  async afterStep(before: GameState, after: GameState, actor: 0 | 1, action: GameAction): Promise<void> {
    if (this.journal.mode === "LEGACY") return;
    if (after.status !== "IN_PROGRESS") {
      const removed = this.journal.entries.map((entry) => entry.seq);
      await this.saveJournal({ ...this.journal, entries: [], request: null }, removed);
      return;
    }
    const cardDb = this.host.cardDb();
    if (!cardDb || !isUndoableStep(before, after, action)) return;
    const recorded = recordUndoStep(this.journal, {
      actor,
      actionType: action.type,
      stepLabel: undoStepLabel(before, after, action, cardDb),
      line: undoLineReason(before, after, actor),
    });
    await this.store.save(recorded.journal, { seq: recorded.seq, state: before }, recorded.dropped);
    this.journal = recorded.journal;
  }

  async handleAction(ws: WebSocket, player: 0 | 1, action: GameAction): Promise<void> {
    let reason: string | null;
    try {
      reason = await this.answer(player, action);
    } catch {
      // commit() has already kept or restored the live state.
      reason = "The undo could not be saved; the game was not changed";
    }
    if (reason) this.host.reject(ws, action, reason);
  }

  private async answer(player: 0 | 1, action: GameAction): Promise<string | null> {
    const request = this.journal.request;
    switch (action.type) {
      case "UNDO":
        if (this.view(player)?.kind !== "free") return "Cannot undo right now";
        return this.applyUndo(player, "FREE");
      case "UNDO_REQUEST": {
        const last = this.journal.entries.at(-1);
        if (this.view(player)?.kind !== "ask" || !last) return "Cannot ask to undo right now";
        await this.saveJournal({ ...this.journal, request: { requester: player, seq: last.seq } });
        this.host.publish();
        return null;
      }
      case "UNDO_REQUEST_CANCEL":
        if (request?.requester !== player) return "There is no undo request to withdraw";
        await this.saveJournal({ ...this.journal, request: null });
        this.host.publish();
        return null;
      case "UNDO_RESPONSE":
        if (!request || request.requester === player) return "There is no undo request to answer";
        if (action.accept) return this.applyUndo(request.requester, "ACCEPTED");
        return this.decline(request.requester, request.seq);
      default:
        return "Not an undo action";
    }
  }

  private async applyUndo(player: 0 | 1, via: "FREE" | "ACCEPTED"): Promise<string | null> {
    const current = this.host.state();
    const popped = popUndoStep(this.journal);
    if (!current || !popped) return "Cannot undo right now";
    const restored = restoreUndoSnapshot(current, await this.store.loadSnapshot(popped.entry.seq));
    const next = emitEvent(restored, "UNDO_APPLIED", player, {
      stepLabel: popped.entry.stepLabel,
      via,
      moves: diffUndoMoves(current, restored),
    });
    await this.host.commit(next);
    await this.saveJournal(popped.journal, [popped.entry.seq]);
    this.host.publish();
    return null;
  }

  private async decline(requester: 0 | 1, seq: number): Promise<string | null> {
    const current = this.host.state();
    if (!current) return "Cannot answer right now";
    const stepLabel = this.journal.entries.find((entry) => entry.seq === seq)?.stepLabel ?? "";
    await this.host.commit(emitEvent(current, "UNDO_DECLINED", requester, { stepLabel }));
    await this.saveJournal({ ...this.journal, request: null });
    this.host.publish();
    return null;
  }

  private async saveJournal(journal: UndoJournalIndex, removed: readonly number[] = []): Promise<void> {
    await this.store.save(journal, undefined, removed);
    this.journal = journal;
  }
}
