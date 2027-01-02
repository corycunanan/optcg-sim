/**
 * OPT-1179 undo journal: the rules of docs/design/UNDO-SPEC.md, as pure
 * functions over a small index. The game states themselves are stored one
 * per entry by `undo-store.ts`; this module never holds them.
 *
 * LEGACY games (created before undo modes) keep the coordinator's one-step
 * undo; the journal is used only for UNLIMITED and ASK_AFTER_REVEAL.
 */

import type {
  CardData,
  GameAction,
  GameEventType,
  GameState,
  LobbyMode,
  UndoLineReason,
  UndoMode,
  UndoView,
} from "../types.js";
import { findCardInstance } from "../engine/state.js";

/** Most steps kept. The oldest fall off; the Undo button stops there. */
export const UNDO_JOURNAL_ENTRY_LIMIT = 60;

export interface UndoEntryMeta {
  /** Storage key suffix of the state before this step. */
  seq: number;
  actor: 0 | 1;
  actionType: GameAction["type"];
  stepLabel: string;
  /** Why undoing this step needs the opponent's OK; null when it is free. */
  line: UndoLineReason | null;
}

export interface UndoJournalIndex {
  version: 1;
  mode: UndoMode;
  nextSeq: number;
  entries: UndoEntryMeta[];
  request: { requester: 0 | 1; seq: number } | null;
  /** Whether each player's client can answer an undo request (§8.5). */
  clientSupport: [boolean, boolean];
}

export function newUndoJournal(mode: UndoMode): UndoJournalIndex {
  return { version: 1, mode, nextSeq: 0, entries: [], request: null, clientSupport: [false, false] };
}

/**
 * Sandbox-style games (one person at the board, or against the computer)
 * always undo freely (§2). A PvP game uses the lobby's choice; a game
 * started without one keeps the old undo.
 */
export function resolveUndoMode(lobbyMode: LobbyMode, requested?: UndoMode): UndoMode {
  if (lobbyMode !== "PVP") return "UNLIMITED";
  return requested ?? "LEGACY";
}

/** Whether any player may undo any step, not just their own (§2). */
export function undoesAnyStep(lobbyMode: LobbyMode): boolean {
  return lobbyMode !== "PVP";
}

const NOT_A_STEP: ReadonlySet<GameAction["type"]> = new Set([
  "UNDO",
  "UNDO_REQUEST",
  "UNDO_REQUEST_CANCEL",
  "UNDO_RESPONSE",
  "CONCEDE",
]);

/** Whether an accepted action is recorded as an undoable step (§1, §4). */
export function isUndoableStep(before: GameState, after: GameState, action: GameAction): boolean {
  return (
    !NOT_A_STEP.has(action.type) &&
    before.status === "IN_PROGRESS" &&
    after.status === "IN_PROGRESS" &&
    before.pregame === null
  );
}

/** Events that show someone a card that was hidden (§3 rule 1). */
const REVEAL_EVENTS: ReadonlySet<GameEventType> = new Set([
  "CARD_DRAWN",
  "DECK_TOP_LOOKED",
  "CARDS_REVEALED",
  "CARD_ADDED_TO_HAND_FROM_LIFE",
  "CARD_REMOVED_FROM_LIFE",
  "LIFE_CARD_TURNED_FACE_UP",
  "LIFE_CARD_FACE_CHANGED",
  "LIFE_SCRIED",
  "TRIGGER_ACTIVATED",
]);

function newEvents(before: GameState, after: GameState) {
  const context = before.executionContext;
  const firstNew = context.clockEpochMs + context.clockCounter;
  return after.eventLog.filter((event) => event.timestamp >= firstNew);
}

/** Instance ids a player could not see before the step. */
function hiddenIdsFor(state: GameState, viewer: 0 | 1): Set<string> {
  const ids = new Set<string>();
  state.players.forEach((player, index) => {
    for (const card of player.deck) ids.add(card.instanceId);
    for (const card of player.life) if (card.face === "DOWN") ids.add(card.instanceId);
    if (index !== viewer) for (const card of player.hand) ids.add(card.instanceId);
  });
  return ids;
}

function mentionsAny(value: unknown, ids: ReadonlySet<string>): boolean {
  if (typeof value === "string") return ids.has(value);
  if (Array.isArray(value)) return value.some((item) => mentionsAny(item, ids));
  if (value && typeof value === "object") {
    return Object.values(value).some((item) => mentionsAny(item, ids));
  }
  return false;
}

/**
 * The line a step crossed, if any (§3). Checked in order: a new turn, a
 * reveal (by event, or a prompt that lays out hidden cards for the actor),
 * then a question put to the opponent.
 */
export function undoLineReason(
  before: GameState,
  after: GameState,
  actor: 0 | 1,
): UndoLineReason | null {
  const events = newEvents(before, after);
  if (after.turn.number !== before.turn.number || events.some((e) => e.type === "TURN_STARTED")) {
    return "TURN_CHANGED";
  }
  if (events.some((event) => REVEAL_EVENTS.has(event.type))) return "REVEAL";
  const prompt = after.pendingPrompt;
  if (prompt && mentionsAny(prompt.options, hiddenIdsFor(before, prompt.respondingPlayer))) {
    return "REVEAL";
  }
  if (prompt && prompt.respondingPlayer !== actor) return "OPPONENT_ASKED";
  const waitingOnDefender =
    after.turn.activePlayerIndex === actor &&
    (after.turn.battleSubPhase === "BLOCK_STEP" || after.turn.battleSubPhase === "COUNTER_STEP");
  return waitingOnDefender ? "OPPONENT_ASKED" : null;
}

function cardName(state: GameState, cardDb: Map<string, CardData>, instanceId: string): string | null {
  const card = findCardInstance(state, instanceId);
  if (!card) return null;
  return cardDb.get(card.cardId)?.name ?? null;
}

/**
 * Public words for a step, for the Undo tooltip, a request and the log
 * ("Undid: played Nami"). Names only cards that are public at the time:
 * a played or attacking card, a DON!! recipient, an activated card on the
 * field. Prompt answers name nothing.
 */
export function undoStepLabel(
  before: GameState,
  after: GameState,
  action: GameAction,
  cardDb: Map<string, CardData>,
): string {
  const named = (instanceId: string, state: GameState, verb: string, fallback: string) => {
    const name = cardName(state, cardDb, instanceId);
    return name ? `${verb} ${name}` : fallback;
  };
  switch (action.type) {
    case "PLAY_CARD":
      return named(action.cardInstanceId, before, "played", "played a card");
    case "ATTACH_DON":
      return named(action.targetInstanceId, before, "gave DON!! to", "gave DON!!");
    case "ACTIVATE_EFFECT": {
      const onField = findCardInstance(before, action.cardInstanceId)?.zone;
      return onField === "HAND"
        ? "activated an effect"
        : named(action.cardInstanceId, before, "activated", "activated an effect");
    }
    case "DECLARE_ATTACK":
      return named(action.attackerInstanceId, before, "attacked with", "attacked");
    case "DECLARE_BLOCKER":
      return named(action.blockerInstanceId, before, "blocked with", "blocked");
    case "USE_COUNTER":
    case "USE_COUNTER_EVENT":
      return named(action.cardInstanceId, after, "countered with", "used a Counter");
    case "ADVANCE_PHASE":
      return "ended the phase";
    case "PASS":
      return "passed";
    case "REVEAL_TRIGGER":
      return action.reveal ? "activated a Trigger" : "added a Life card to hand";
    default:
      return "made a choice";
  }
}

export interface UndoViewContext {
  lobbyMode: LobbyMode;
  /** A player is away, so the game is paused. */
  paused: boolean;
  /** The old one-step undo, for LEGACY games. */
  legacyCanUndo: boolean;
}

/** What the Undo button does for `player` now (§4, §5, §6). */
export function undoViewFor(
  journal: UndoJournalIndex,
  state: GameState,
  player: 0 | 1,
  context: UndoViewContext,
): UndoView {
  const request = journal.request
    ? {
        requester: journal.request.requester,
        stepLabel: journal.entries.find((entry) => entry.seq === journal.request!.seq)?.stepLabel ?? "",
      }
    : null;
  const view = (kind: UndoView["kind"], extra: Partial<UndoView> = {}): UndoView => ({
    mode: journal.mode,
    kind,
    request,
    ...extra,
  });
  if (journal.mode === "LEGACY") return view(context.legacyCanUndo ? "free" : "none");
  if (state.status !== "IN_PROGRESS" || context.paused || request) return view("none");
  const last = journal.entries.at(-1);
  if (!last) return view("none");
  const stepLabel = last.stepLabel;

  if (journal.mode === "UNLIMITED") {
    return last.actor === player || undoesAnyStep(context.lobbyMode)
      ? view("free", { stepLabel })
      : view("none");
  }

  const bothCanAnswer = journal.clientSupport[0] && journal.clientSupport[1];
  if (last.actor === player) {
    if (last.line === null) return view("free", { stepLabel });
    return bothCanAnswer ? view("ask", { stepLabel, reason: last.line }) : view("none");
  }
  if (player !== state.turn.activePlayerIndex || !bothCanAnswer) return view("none");
  return view("ask", { stepLabel, reason: "OPPONENT_ACTED" });
}

/** Adds the state before a step; drops the oldest past the limit. */
export function recordUndoStep(
  journal: UndoJournalIndex,
  entry: Omit<UndoEntryMeta, "seq">,
): { journal: UndoJournalIndex; seq: number; dropped: number[] } {
  const seq = journal.nextSeq;
  const entries = [...journal.entries, { ...entry, seq }];
  const overflow = Math.max(0, entries.length - UNDO_JOURNAL_ENTRY_LIMIT);
  return {
    journal: { ...journal, nextSeq: seq + 1, entries: entries.slice(overflow) },
    seq,
    dropped: entries.slice(0, overflow).map((dropped) => dropped.seq),
  };
}

/** Removes the latest entry, which the undo restores. */
export function popUndoStep(journal: UndoJournalIndex): {
  journal: UndoJournalIndex;
  entry: UndoEntryMeta;
} | null {
  const entry = journal.entries.at(-1);
  if (!entry) return null;
  return { journal: { ...journal, entries: journal.entries.slice(0, -1), request: null }, entry };
}

/**
 * Restores a snapshot over the current state. Presence stays as it is now,
 * and the clock and id counters never run backwards, so events after the
 * undo still sort after everything the clients have seen. The random
 * streams come back with the snapshot, so a redone shuffle repeats (§1).
 */
export function restoreUndoSnapshot(current: GameState, snapshot: GameState): GameState {
  const players = snapshot.players.map((player, index) => ({
    ...player,
    connected: current.players[index].connected,
    awayReason: current.players[index].awayReason,
    rejoinDeadlineAt: current.players[index].rejoinDeadlineAt,
  })) as GameState["players"];
  const now = current.executionContext;
  return {
    ...snapshot,
    players,
    executionContext: {
      ...snapshot.executionContext,
      idCounter: Math.max(snapshot.executionContext.idCounter, now.idCounter),
      clockCounter: Math.max(snapshot.executionContext.clockCounter, now.clockCounter),
    },
  };
}
