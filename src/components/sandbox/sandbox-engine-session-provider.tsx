"use client";

// Engine-driven session for the Animation Sandbox playground mode (OPT-305).
// Drives the production `BoardLayout` against the real `runPipeline` loop:
// dispatched actions flow through the engine, the resulting state replaces
// the hook's state, and the engine's growing `eventLog` flows out through
// the same `game.eventLog` field the scripted hook (OPT-286) exposes.
//
// Two pieces:
//   - `hydrateToGameState`: pure builder that fills engine-only `GameState`
//     fields (`effectStack`, `triggerRegistry`, `pendingPrompt`, etc.) so a
//     scenario's `PartialGameState` can be handed straight to `runPipeline`.
//   - `useSandboxEngineSession`: thin React wrapper that owns the engine
//     state, exposes `dispatch`/`reset`, and projects the engine state into
//     the same `game`/`navigation` shape the scripted provider returns.
//
// Field drift surface: the returned `game` mirrors `SandboxGameSession["game"]`
// so `BoardLayout` consumes either hook without branching. The contract test
// in `__tests__/sandbox-engine-session-provider.test.ts` builds a
// `BoardLayoutProps` value from the projection — the same pattern OPT-286
// established for the scripted provider.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  CardDb,
  GameAction,
  GameEvent,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import type { CardData, GameState } from "@engine/types";
import type {
  PartialGameState,
  PartialPlayerState,
} from "@/lib/sandbox/scenarios/types";
import { runPipeline } from "@engine/engine/pipeline";
import { surfaceDamageFramePrompt } from "@engine/engine/damage-frames";
import { resumePromptLifecycle } from "@engine/session/prompt-lifecycle";
import { reconcileExecutionContextIdCounter } from "@engine/engine/execution-context";
import { emitEvent } from "@engine/engine/events";
import {
  isUndoableStep,
  restoreUndoSnapshot,
  undoStepLabel,
  UNDO_JOURNAL_ENTRY_LIMIT,
} from "@engine/session/undo-journal";
import { diffUndoMoves } from "@engine/session/undo-moves";
import { createSandboxExecutionContext } from "@/lib/sandbox/execution-context";
import { withPromptId } from "@/lib/game/prompt-response";
import type {
  SandboxGameSession,
  SandboxGameSessionGame,
  SandboxGameSessionNavigation,
} from "./sandbox-session-provider";

// ─── Public types ──────────────────────────────────────────────────────

export interface SandboxEngineSessionInput {
  initialState: PartialGameState;
  cardDb: Map<string, CardData>;
  /** See `Scenario.opponentAutoplay`. */
  opponentAutoplay?: { blockWith?: string; delayMs: number };
}

export interface SandboxEngineSession {
  game: SandboxGameSession["game"];
  navigation: SandboxGameSession["navigation"];
  dispatch: (action: GameAction) => void;
  reset: () => void;
  eventLog: GameEvent[];
}

export interface SandboxEngineState {
  gameState: GameState;
  promptSequence: number;
  /** OPT-1179: the sandbox is always Unlimited undo. One entry per step the
   *  viewer took, newest last; the opponent's autoplay replies are not
   *  steps of their own. */
  undoStack?: readonly SandboxUndoEntry[];
}

export interface SandboxUndoEntry {
  state: GameState;
  promptSequence: number;
  stepLabel: string;
}

// ─── Pure builders ─────────────────────────────────────────────────────

export function hydrateToGameState(partial: PartialGameState): GameState {
  // OPT-891: the fixed sandbox context starts at idCounter 0; raise it past any
  // allocator-format ids a scenario authored so the engine never reuses one.
  return reconcileExecutionContextIdCounter({
    id: "sandbox",
    executionContext: createSandboxExecutionContext(),
    players: [
      hydratePlayer(partial.players[0]),
      hydratePlayer(partial.players[1]),
    ],
    turn: partial.turn,
    pregame: null,
    activeEffects: [],
    prohibitions: [],
    scheduledActions: [],
    oneTimeModifiers: [],
    triggerRegistry: [],
    pendingPrompt: null,
    effectStack: [],
    eventLog: [],
    status: "IN_PROGRESS",
    winner: null,
    winReason: null,
  });
}

const SANDBOX_LIFECYCLE_SERVICES = {
  drainPregame: (state: GameState) => state,
  advanceStartOfTurn: (state: GameState) => state,
};

/**
 * One sandbox action, routed as GameSession does (OPT-963): a reply to the
 * pending prompt (a Trigger window's Reveal/Skip, a target selection, a
 * choice) goes through the prompt lifecycle; everything else through the
 * pipeline, which rejects prompt replies. A stale or rejected reply leaves the
 * state as it was and logs a `[sandbox]` warning (OPT-1009). The next Trigger window's prompt is surfaced afterwards, as the
 * coordinator does after every action.
 */
export function applySandboxAction(
  gameState: GameState,
  action: GameAction,
  cardDb: Map<string, CardData>,
  myIndex: 0 | 1
): GameState {
  if (gameState.pendingPrompt && action.type !== "CONCEDE") {
    // A stale reply names another prompt (the coordinator's own check).
    const expected = gameState.pendingPrompt.promptId;
    const given = "promptId" in action ? action.promptId : undefined;
    if (expected && given !== expected) {
      warnSandboxReply("stale", action, expected, given);
      return gameState;
    }
    const resumed = resumePromptLifecycle(
      gameState,
      action,
      cardDb,
      SANDBOX_LIFECYCLE_SERVICES
    );
    if (resumed.responseRejected) {
      warnSandboxReply(
        resumed.reprompted ? "reprompted" : "rejected",
        action,
        expected,
        given
      );
      // A reprompt carries a refreshed prompt for the same choice, which the
      // coordinator persists and sends; keep it rather than the old one.
      return resumed.reprompted ? resumed.state : gameState;
    }
    return surfaceDamageFramePrompt(resumed.state, cardDb);
  }
  const next = runPipeline(gameState, action, cardDb, myIndex);
  return next.valid ? surfaceDamageFramePrompt(next.state, cardDb) : next.state;
}

/**
 * OPT-1009: a prompt reply the engine did not accept leaves the board as it
 * was, which looks exactly like a no-op. Warn so a scenario author can tell
 * the two apart.
 */
function warnSandboxReply(
  outcome: "stale" | "rejected" | "reprompted",
  action: GameAction,
  expectedPromptId: string | undefined,
  givenPromptId: string | undefined
): void {
  const detail =
    outcome === "stale"
      ? "names a prompt that is no longer pending"
      : outcome === "reprompted"
        ? "was declined and the prompt was asked again with refreshed choices"
        : "was rejected by the engine; the state is unchanged";
  console.warn(`[sandbox] ${action.type} reply ${detail}.`, {
    action,
    expectedPromptId,
    givenPromptId,
  });
}

export function withSandboxPromptIdentity(
  gameState: GameState,
  promptSequence: number
): SandboxEngineState {
  if (!gameState.pendingPrompt || gameState.pendingPrompt.promptId) {
    return { gameState, promptSequence };
  }

  const nextPromptSequence = promptSequence + 1;
  return {
    gameState: {
      ...gameState,
      pendingPrompt: {
        ...gameState.pendingPrompt,
        promptId: `sandbox-engine-prompt-${nextPromptSequence}`,
      },
    },
    promptSequence: nextPromptSequence,
  };
}

/**
 * One board dispatch: the reducer behind `useSandboxEngineSession`. The board
 * sends prompt replies without a promptId, so stamp the pending prompt's id as
 * the live socket does (OPT-1043); otherwise every reply reads as stale.
 */
export function dispatchSandboxAction(
  previous: SandboxEngineState,
  action: GameAction,
  cardDb: Map<string, CardData>,
  myIndex: 0 | 1
): SandboxEngineState {
  const undoStack = previous.undoStack ?? [];
  if (action.type === "UNDO") return undoSandboxStep(previous, myIndex);
  const next = applySandboxAction(
    previous.gameState,
    withPromptId(action, previous.gameState.pendingPrompt?.promptId),
    cardDb,
    myIndex
  );
  const stepped = withSandboxPromptIdentity(next, previous.promptSequence);
  // A finished game has nothing left to undo (UNDO-SPEC §4).
  if (next.status !== "IN_PROGRESS") return { ...stepped, undoStack: [] };
  if (
    next === previous.gameState ||
    !isUndoableStep(previous.gameState, next, action)
  ) {
    return { ...stepped, undoStack };
  }
  const entry: SandboxUndoEntry = {
    state: previous.gameState,
    promptSequence: previous.promptSequence,
    stepLabel: undoStepLabel(previous.gameState, next, action, cardDb),
  };
  return {
    ...stepped,
    undoStack: [...undoStack, entry].slice(-UNDO_JOURNAL_ENTRY_LIMIT),
  };
}

/** OPT-1179: take the viewer's latest step back, with the same UNDO_APPLIED
 *  event the live game sends, so the board flies the cards back. */
export function undoSandboxStep(
  previous: SandboxEngineState,
  myIndex: 0 | 1
): SandboxEngineState {
  const undoStack = previous.undoStack ?? [];
  const entry = undoStack.at(-1);
  if (!entry) return previous;
  const current = previous.gameState;
  const restored = restoreUndoSnapshot(current, entry.state);
  return {
    gameState: emitEvent(restored, "UNDO_APPLIED", myIndex, {
      stepLabel: entry.stepLabel,
      via: "FREE",
      moves: diffUndoMoves(current, restored),
    }),
    // Prompt ids only move forward, so a restored prompt is not a stale one.
    promptSequence: Math.max(entry.promptSequence, previous.promptSequence),
    undoStack: undoStack.slice(0, -1),
  };
}

/**
 * The opponent's reply to the viewer's attack, or null when the opponent
 * has nothing to answer (OPT-1172 sandbox autoplay).
 */
export function opponentBattleReply(
  state: GameState,
  myIndex: 0 | 1,
  blockWith?: string
): GameAction | null {
  const turn = state.turn;
  if (turn.activePlayerIndex !== myIndex || !turn.battle) return null;
  if (state.pendingPrompt) return null;
  if (turn.battleSubPhase === "BLOCK_STEP") {
    const oppIndex: 0 | 1 = myIndex === 0 ? 1 : 0;
    const blocker = blockWith
      ? state.players[oppIndex].characters.find(
          (card) => card?.instanceId === blockWith
        )
      : null;
    if (
      blocker &&
      blocker.state === "ACTIVE" &&
      turn.battle.targetInstanceId !== blocker.instanceId &&
      !turn.battle.blockerActivated
    ) {
      return { type: "DECLARE_BLOCKER", blockerInstanceId: blocker.instanceId };
    }
    return { type: "PASS" };
  }
  if (turn.battleSubPhase === "COUNTER_STEP") return { type: "PASS" };
  return null;
}

export function buildEngineSessionGame(
  state: GameState,
  cardDb: CardDb,
  myIndex: 0 | 1,
  sendAction: (action: GameAction) => void,
  canUndo = false
): SandboxGameSessionGame {
  const oppIndex: 0 | 1 = myIndex === 0 ? 1 : 0;
  const me = state.players[myIndex];
  const opp = state.players[oppIndex];
  const turn = state.turn;
  const activePrompt: PromptOptions | null =
    state.pendingPrompt?.options ?? null;
  const activePromptId = state.pendingPrompt?.promptId ?? null;
  const gameOver =
    state.status === "FINISHED" || state.status === "ABANDONED"
      ? { winner: state.winner, reason: state.winReason ?? "" }
      : null;

  return {
    gameState: state,
    cardDb,
    cardDbReady: true,
    connectionStatus: "connected",
    lastError: null,
    activePrompt,
    activePromptId,
    gameOver,
    sendAction,
    myIndex,
    me,
    opp,
    turn,
    isMyTurn: turn.activePlayerIndex === myIndex,
    phase: turn.phase,
    battlePhase: turn.battleSubPhase,
    inBattle: !!turn.battleSubPhase,
    matchClosed: false,
    canUndo,
    retryConnection: noop,
    connectivityFailed: false,
    eventLog: state.eventLog,
  };
}

// ─── React surface ─────────────────────────────────────────────────────

export function useSandboxEngineSession(
  input: SandboxEngineSessionInput
): SandboxEngineSession {
  const { initialState, cardDb, opponentAutoplay } = input;
  const myIndex = initialState.myIndex;

  const [engineState, setEngineState] = useState<SandboxEngineState>(() => ({
    gameState: hydrateToGameState(initialState),
    promptSequence: 0,
  }));
  const state = engineState.gameState;

  const router = useRouter();
  const handleBackToLobbies = useCallback(() => {
    router.push("/sandbox");
  }, [router]);

  const dispatch = useCallback(
    (action: GameAction) => {
      setEngineState((previous) =>
        dispatchSandboxAction(previous, action, cardDb, myIndex)
      );
    },
    [cardDb, myIndex]
  );

  // OPT-1172: the opponent answers the viewer's attack step by step.
  const opponentReply = opponentAutoplay
    ? opponentBattleReply(state, myIndex, opponentAutoplay.blockWith)
    : null;
  const replyKey = opponentReply
    ? `${JSON.stringify(opponentReply)}@${state.eventLog.length}`
    : null;
  const blockWith = opponentAutoplay?.blockWith;
  const replyDelayMs = opponentAutoplay?.delayMs ?? 0;
  useEffect(() => {
    if (!replyKey) return;
    const reply = JSON.parse(replyKey.slice(0, replyKey.lastIndexOf("@"))) as GameAction;
    const oppIndex: 0 | 1 = myIndex === 0 ? 1 : 0;
    const timer = setTimeout(() => {
      setEngineState((previous) => ({
        ...withSandboxPromptIdentity(
          applySandboxAction(previous.gameState, reply, cardDb, oppIndex),
          previous.promptSequence
        ),
        undoStack: previous.undoStack,
      }));
    }, replyDelayMs);
    return () => clearTimeout(timer);
  }, [replyKey, replyDelayMs, blockWith, cardDb, myIndex]);

  const reset = useCallback(() => {
    setEngineState({
      gameState: hydrateToGameState(initialState),
      promptSequence: 0,
    });
  }, [initialState]);

  // Engine consumes a Map; BoardLayout consumes a Record. Project once.
  const cardDbRecord = useMemo<CardDb>(() => {
    const record: CardDb = {};
    for (const [cardId, data] of cardDb) record[cardId] = data;
    return record;
  }, [cardDb]);

  const canUndo = (engineState.undoStack?.length ?? 0) > 0;
  const game = useMemo(
    () => buildEngineSessionGame(state, cardDbRecord, myIndex, dispatch, canUndo),
    [state, cardDbRecord, myIndex, dispatch, canUndo]
  );

  const navigation = useMemo<SandboxGameSessionNavigation>(
    () => ({
      remoteGameStatus: null,
      fallbackConcedeAvailable: false,
      fallbackSubmitting: false,
      fallbackError: null,
      handleFallbackConcede: asyncNoop,
      leavingGame: false,
      leaveError: null,
      handleLeaveGame: asyncNoop,
      handleBackToLobbies: async () => {
        handleBackToLobbies();
      },
    }),
    [handleBackToLobbies]
  );

  return {
    game,
    navigation,
    dispatch,
    reset,
    eventLog: state.eventLog,
  };
}

// ─── helpers ───────────────────────────────────────────────────────────

function hydratePlayer(p: PartialPlayerState): PlayerState {
  return {
    playerId: p.playerId,
    leader: p.leader,
    characters: p.characters,
    stage: p.stage,
    donCostArea: p.donCostArea,
    hand: p.hand,
    deck: p.deck,
    trash: p.trash,
    donDeck: p.donDeck,
    life: p.life,
    removedFromGame: [],
    deckList: [],
    connected: true,
    awayReason: null,
    rejoinDeadlineAt: null,
    sleeveUrl: p.sleeveUrl ?? null,
    donArtUrl: p.donArtUrl ?? null,
    donBackUrl: p.donBackUrl ?? null,
  };
}

function noop(): void {}
async function asyncNoop(): Promise<void> {}
