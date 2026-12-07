import { promoteGameStateForWriter } from "./persistence.js";
import { hasNativeCostSemantics } from "../engine/native-cost-semantics.js";
import {
  publishCostOwnerRoots,
  costRootMatches,
} from "../engine/effect-resolver/cost/transaction.js";
import { drainPendingWork } from "../engine/pending-work-drain.js";
import { resolverExecutionServices } from "../engine/effect-resolver/resolver.js";
import type {
  CardData,
  GameAction,
  GameState,
  PendingPromptState,
  PromptType,
} from "../types.js";
import { isStartOfTurnAutoPhase } from "../engine/phases.js";
import { runPipeline } from "../engine/pipeline.js";
import { skippableBattleStep } from "../engine/battle-step-skip.js";
import { promptAutoResolvedEvent } from "../engine/auto-resolved.js";
import { emitPendingEvent } from "../engine/events.js";
import { setPlayerConnected } from "../engine/state.js";
import { boundUndoHistory } from "./history.js";

type DurablePromptType = Extract<
  PromptType,
  | "SELECT_TARGET"
  | "ARRANGE_TOP_CARDS"
  | "REDISTRIBUTE_DON"
  | "PLAYER_CHOICE"
  | "OPTIONAL_EFFECT"
  | "REVEAL_TRIGGER"
>;

const EXPECTED_RESPONSE_TYPES: Record<
  DurablePromptType,
  ReadonlyArray<GameAction["type"]>
> = {
  SELECT_TARGET: ["SELECT_TARGET"],
  ARRANGE_TOP_CARDS: ["ARRANGE_TOP_CARDS"],
  REDISTRIBUTE_DON: ["REDISTRIBUTE_DON"],
  PLAYER_CHOICE: ["PLAYER_CHOICE"],
  OPTIONAL_EFFECT: ["PLAYER_CHOICE", "PASS"],
  REVEAL_TRIGGER: ["REVEAL_TRIGGER"],
};

function isDurablePromptType(value: PromptType): value is DurablePromptType {
  return value in EXPECTED_RESPONSE_TYPES;
}

export type PromptRoute =
  | { kind: "pipeline"; state: GameState }
  | { kind: "resume"; state: GameState }
  | { kind: "reject"; reason: string; state: GameState };

export interface PresenceUpdate {
  connected: boolean;
  awayReason: "LEFT" | "DISCONNECTED" | null;
  rejoinDeadlineAt: number | null;
}

export type SessionActionResult =
  | {
      kind: "reject";
      state: GameState;
      undoHistory: GameState[];
      reason: string;
    }
  | {
      kind: "resume";
      state: GameState;
      undoHistory: GameState[];
    }
  | {
      kind: "undo";
      state: GameState;
      undoHistory: GameState[];
      canUndo: boolean;
    }
  | {
      kind: "applied";
      state: GameState;
      undoHistory: GameState[];
      canUndo: boolean;
      gameOver?: { winner: 0 | 1 | null; reason: string };
    };

const INACTIVE_PLAYER_ACTIONS = new Set<GameAction["type"]>([
  "DECLARE_BLOCKER",
  "USE_COUNTER",
  "USE_COUNTER_EVENT",
  "REVEAL_TRIGGER",
  "PASS",
]);

const UNDOABLE_ACTIONS = new Set<GameAction["type"]>([
  "PLAY_CARD",
  "ATTACH_DON",
  "ACTIVATE_EFFECT",
  "ADVANCE_PHASE",
]);

/**
 * Serializes engine commands and owns session-level action/prompt policy.
 * It has no Cloudflare, WebSocket, storage, or network dependency.
 */
export interface SessionCoordinatorOptions {
  /**
   * OPT-1078: pass the Block or Counter Step for a defender who cannot answer
   * it. The live session (GameSession) turns this on. It is off by default so
   * the pinned writer and replay corpora, which drive this coordinator with
   * the explicit PASS that earlier workers required, keep replaying unchanged.
   */
  autoPassUnanswerableBattleSteps?: boolean;
}

export class SessionCoordinator {
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly options: SessionCoordinatorOptions = {}) {}

  run<T>(command: () => Promise<T>): Promise<T> {
    const result = this.tail.then(command);
    this.tail = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  routePromptResponse(
    state: GameState,
    playerIndex: 0 | 1,
    action: GameAction
  ): PromptRoute {
    if (!state.pendingPrompt) {
      return promptResponseId(action)
        ? { kind: "reject", reason: "That prompt response is stale", state }
        : { kind: "pipeline", state };
    }

    if (action.type === "CONCEDE") return { kind: "pipeline", state };
    const prompt = state.pendingPrompt;
    const promptType = prompt.options.promptType;
    const expected = isDurablePromptType(promptType)
      ? EXPECTED_RESPONSE_TYPES[promptType]
      : null;
    if (!expected) {
      return {
        kind: "reject",
        reason: "Waiting for player to respond to prompt",
        state,
      };
    }
    if (playerIndex !== prompt.respondingPlayer) {
      return {
        kind: "reject",
        reason: "Waiting for opponent to respond to prompt",
        state,
      };
    }
    if (!expected.includes(action.type)) {
      return {
        kind: "reject",
        reason: `Expected a ${promptType} response`,
        state,
      };
    }
    if (prompt.promptId && promptResponseId(action) !== prompt.promptId) {
      return { kind: "reject", reason: "That prompt response is stale", state };
    }

    const reason = validatePromptPayload(prompt, action);
    if (reason) return { kind: "reject", reason, state };
    // OPT-963: a REVEAL_TRIGGER prompt names the damage frame that owns it and
    // is answered through the prompt lifecycle like every other prompt.
    return { kind: "resume", state };
  }

  executeAction(
    initialState: GameState,
    initialUndoHistory: readonly GameState[],
    playerIndex: 0 | 1,
    action: GameAction,
    cardDb: Map<string, CardData>
  ): SessionActionResult {
    // Loaded/new-game sessions are already v8. Typed historical callers use the
    // same validated ingress; a rejected action must retain its original bytes.
    let state: GameState;
    let history: readonly GameState[];
    try {
      const promote = promoteGameStateForWriter;
      state = promote(initialState, "state");
      history = initialUndoHistory.map((value, index) => promote(value, `undoHistory[${index}]`));
    } catch (error) {
      // Failed ingress has not proved any retention or normalization safe.
      // Return the original history entries even when an invalid oldest input
      // would otherwise fall outside the normal undo window.
      return { kind: "reject", state: initialState, undoHistory: [...initialUndoHistory],
        reason: error instanceof Error ? error.message : "Invalid game state" };
    }
    const result = this.executeWriterAction(state, history, playerIndex, action, cardDb);
    return result.kind === "reject"
      ? { ...result, state: initialState, undoHistory: result.undoHistory.length === initialUndoHistory.length
          ? [...initialUndoHistory] : boundUndoHistory(initialUndoHistory) }
      : result;
  }

  private executeWriterAction(
    initialState: GameState,
    initialUndoHistory: readonly GameState[],
    playerIndex: 0 | 1,
    action: GameAction,
    cardDb: Map<string, CardData>
  ): SessionActionResult {
    const undoHistory = boundUndoHistory(initialUndoHistory);
    if (
      initialState.status === "FINISHED" ||
      initialState.status === "ABANDONED"
    ) {
      return {
        kind: "reject",
        state: initialState,
        undoHistory,
        reason: "Game is already over",
      };
    }

    if (action.type === "UNDO") {
      if (!this.canUndo(initialState, undoHistory, playerIndex)) {
        return {
          kind: "reject",
          state: initialState,
          undoHistory,
          reason: "Cannot undo right now",
        };
      }
      const state = undoHistory.pop()!;
      return {
        kind: "undo",
        state,
        undoHistory,
        canUndo: this.canUndo(state, undoHistory, playerIndex),
      };
    }

    const pauseReason = this.pauseReason(initialState, playerIndex);
    if (pauseReason && action.type !== "CONCEDE") {
      return {
        kind: "reject",
        state: initialState,
        undoHistory,
        reason: pauseReason,
      };
    }

    const promptRoute = this.routePromptResponse(
      initialState,
      playerIndex,
      action
    );
    if (promptRoute.kind === "reject") {
      return {
        kind: "reject",
        state: promptRoute.state,
        undoHistory,
        reason: promptRoute.reason,
      };
    }
    if (promptRoute.kind === "resume") {
      return { kind: "resume", state: promptRoute.state, undoHistory };
    }

    const stateBeforePipeline = promptRoute.state;
    if (action.type !== "CONCEDE") {
      const expectedPlayer: 0 | 1 = INACTIVE_PLAYER_ACTIONS.has(action.type)
        ? stateBeforePipeline.turn.activePlayerIndex === 0
          ? 1
          : 0
        : stateBeforePipeline.turn.activePlayerIndex;
      if (playerIndex !== expectedPlayer) {
        return {
          kind: "reject",
          state: stateBeforePipeline,
          undoHistory,
          reason: "Not your turn",
        };
      }
    }

    let nextUndoHistory = UNDOABLE_ACTIONS.has(action.type)
      ? [stateBeforePipeline]
      : [];
    let pipeline = runPipeline(
      stateBeforePipeline,
      action,
      cardDb,
      playerIndex
    );
    if (!pipeline.valid) {
      return {
        kind: "reject",
        state: stateBeforePipeline,
        undoHistory: [...initialUndoHistory],
        reason: pipeline.error ?? "Invalid action",
      };
    }
    if (!pipeline.gameOver) {
      pipeline = {
        ...pipeline,
        state: this.advanceStartOfTurn(pipeline.state, cardDb),
      };
    }

    let state = pipeline.state;
    if (state.pendingPrompt || state.effectStack.length > 0)
      nextUndoHistory = [];
    state = this.surfaceRevealTrigger(state, cardDb);
    if (this.options.autoPassUnanswerableBattleSteps) {
      const skipped = this.passSkippedBattleSteps(state, cardDb);
      state = skipped.state;
      if (skipped.gameOver) {
        pipeline = { ...pipeline, gameOver: skipped.gameOver };
      }
    }
    // Final session cleanup may append history after pipeline publication.
    const priorIds = new Set(stateBeforePipeline.effectStack.map(frame => frame.id));
    const published = publishCostOwnerRoots(state, frame => !priorIds.has(frame.id));
    if (!published) return { kind: "reject", state: stateBeforePipeline,
      undoHistory: [...initialUndoHistory], reason: "Ambiguous cost history publication" };
    state = published;
    if (pipeline.gameOver) nextUndoHistory = [];
    return {
      kind: "applied",
      state,
      undoHistory: nextUndoHistory,
      canUndo:
        nextUndoHistory.length > 0 &&
        !state.pendingPrompt &&
        state.effectStack.length === 0 &&
        !state.turn.battleSubPhase,
      gameOver: pipeline.gameOver,
    };
  }

  advanceStartOfTurn(
    state: GameState,
    cardDb: Map<string, CardData>
  ): GameState {
    let current = state;
    while (
      current.status === "IN_PROGRESS" &&
      isStartOfTurnAutoPhase(current)
    ) {
      const result = runPipeline(
        current,
        { type: "ADVANCE_PHASE" },
        cardDb,
        current.turn.activePlayerIndex
      );
      if (!result.valid) break;
      current = result.state;
    }
    return current;
  }

  /**
   * OPT-1078: take the defender's PASS for them when the battle step they
   * would be asked about has no answer they could give — no usable [Blocker]
   * in the Block Step, no cards in hand in the Counter Step — and write an
   * "Auto-resolved" line. Both reasons are public (PROMPT-SPEC.md §9).
   *
   * It runs as part of the same session step, once the state has settled, so
   * effects that fire between the steps have already resolved and no prompt
   * is waiting. A PASS the pipeline refuses leaves the step open rather than
   * trapping the battle.
   */
  passSkippedBattleSteps(
    state: GameState,
    cardDb: Map<string, CardData>
  ): { state: GameState; gameOver?: { winner: 0 | 1 | null; reason: string } } {
    if (!this.options.autoPassUnanswerableBattleSteps) return { state };
    let current = state;
    let gameOver: { winner: 0 | 1 | null; reason: string } | undefined;

    for (let guard = 0; guard < 3; guard += 1) {
      const skip = skippableBattleStep(current, cardDb);
      if (!skip) break;
      const announced = emitPendingEvent(
        current,
        promptAutoResolvedEvent(current, skip.defender, skip.detail),
        skip.defender
      );
      const passed = runPipeline(announced, { type: "PASS" }, cardDb, skip.defender);
      if (!passed.valid) break;
      current = this.surfaceRevealTrigger(passed.state, cardDb);
      if (passed.gameOver) {
        gameOver = passed.gameOver;
        break;
      }
    }

    return gameOver ? { state: current, gameOver } : { state: current };
  }

  /**
   * OPT-963: a damage frame at its Trigger window owns its REVEAL_TRIGGER
   * prompt; the engine attaches it when the frame pauses or when the frames
   * above it unwind. This keeps the session's call sites and reads only the
   * top frame, never a turn or battle side channel.
   */
  surfaceRevealTrigger(
    state: GameState,
    cardDb: Map<string, CardData>
  ): GameState {
    if (state.pendingPrompt) return state;
    const result = drainPendingWork(
      { state, events: [], resolved: true },
      cardDb,
      resolverExecutionServices
    );
    return result.pendingPrompt
      ? { ...result.state, pendingPrompt: result.pendingPrompt }
      : result.state;
  }

  setPlayerPresence(
    state: GameState,
    playerIndex: 0 | 1,
    update: PresenceUpdate
  ): GameState {
    const connected = setPlayerConnected(state, playerIndex, update.connected);
    const players: GameState["players"] = [
      connected.players[0],
      connected.players[1],
    ];
    players[playerIndex] = { ...players[playerIndex], ...update };
    const published = { ...connected, players };
    // Presence is a sanctioned exact transport delta, including under a cost
    // replacement child. Never bless an unrelated gameplay divergence.
    if (
      !hasNativeCostSemantics(state) ||
      state.effectStack.some(
        (frame) =>
          frame.costExpectedRoot &&
          !costRootMatches(state, frame.costExpectedRoot)
      )
    )
      return published;
    const presence = {
      connected: update.connected,
      awayReason: update.awayReason,
      rejoinDeadlineAt: update.rejoinDeadlineAt,
    };
    return {
      ...published,
      effectStack: published.effectStack.map((frame) => {
        if (!frame.costExpectedRoot || !frame.costTransactionState)
          return frame;
        const patch = (
          snapshot: NonNullable<typeof frame.costExpectedRoot>
        ) => {
          const patched: GameState["players"] = [...snapshot.players];
          patched[playerIndex] = { ...patched[playerIndex], ...presence };
          return { ...snapshot, players: patched };
        };
        return {
          ...frame,
          costExpectedRoot: patch(frame.costExpectedRoot),
          costTransactionState: patch(frame.costTransactionState),
        };
      }),
    };
  }

  canUndo(
    state: GameState | null,
    undoHistory: readonly GameState[],
    playerIndex: 0 | 1
  ): boolean {
    return (
      !!state &&
      undoHistory.length > 0 &&
      state.status === "IN_PROGRESS" &&
      playerIndex === state.turn.activePlayerIndex &&
      !state.pendingPrompt &&
      state.effectStack.length === 0 &&
      !state.turn.battleSubPhase
    );
  }

  pauseReason(state: GameState | null, playerIndex: 0 | 1): string | null {
    if (!state) return null;
    const awayPlayers = ([0, 1] as const).filter((index) => {
      const player = state.players[index];
      return !player.connected && player.rejoinDeadlineAt !== null;
    });
    if (awayPlayers.length === 0) return null;
    if (awayPlayers.length === 2)
      return "Both players are away. Rejoin to continue.";

    const awayPlayer = awayPlayers[0];
    if (awayPlayer === playerIndex)
      return "You left the game. Rejoin to continue.";
    if (state.turn.activePlayerIndex === awayPlayer) {
      return `Waiting for Player ${awayPlayer + 1} to rejoin for their turn.`;
    }
    const subPhase = state.turn.battleSubPhase;
    if (
      subPhase === "BLOCK_STEP" ||
      subPhase === "COUNTER_STEP" ||
      subPhase === "DAMAGE_STEP"
    ) {
      return `Waiting for Player ${awayPlayer + 1} to rejoin before battle can continue.`;
    }
    return null;
  }
}

export function isDeclineResponse(action: GameAction): boolean {
  return (
    action.type === "PASS" ||
    (action.type === "PLAYER_CHOICE" && action.choiceId === "skip")
  );
}

function promptResponseId(action: GameAction): string | undefined {
  return "promptId" in action ? action.promptId : undefined;
}

function validatePromptPayload(
  prompt: PendingPromptState,
  action: GameAction
): string | null {
  if (
    prompt.options.promptType === "SELECT_TARGET" &&
    action.type === "SELECT_TARGET"
  ) {
    return selectTargetReplyViolation(
      prompt.options,
      action.selectedInstanceIds ?? []
    );
  }
  if (
    prompt.options.promptType === "ARRANGE_TOP_CARDS" &&
    action.type === "ARRANGE_TOP_CARDS"
  ) {
    return validateArrangeResponse(prompt.options, action);
  }
  if (
    prompt.options.promptType === "PLAYER_CHOICE" &&
    action.type === "PLAYER_CHOICE"
  ) {
    if (prompt.options.confirmOrSkip && action.choiceId === "skip") {
      return null;
    }
    return prompt.options.choices.some(
      (choice) => choice.id === action.choiceId && !choice.disabled
    )
      ? null
      : "That choice is no longer available";
  }
  if (
    prompt.options.promptType === "OPTIONAL_EFFECT" &&
    action.type === "PLAYER_CHOICE"
  ) {
    return action.choiceId === "activate" ||
      action.choiceId === "accept" ||
      action.choiceId === "skip"
      ? null
      : "That choice is no longer available";
  }
  return null;
}

type SelectTargetOptions = Extract<
  PendingPromptState["options"],
  { promptType: "SELECT_TARGET" }
>;

/**
 * OPT-870: the shape check every SELECT_TARGET reply must pass before any
 * resume handler runs — each card named at most once, and a selection size
 * within the prompt's advertised countMin..countMax. The minimum is clamped
 * to what the offer can actually satisfy (the offered cards, and for
 * dual_targets each slot's own candidates), so a prompt whose countMin
 * exceeds the legal candidates never deadlocks. Membership, per-slot
 * assignment and resume-time eligibility stay with the resume handlers.
 * Returns a rejection reason, or null when the reply is well-formed.
 */
export function selectTargetReplyViolation(
  options: SelectTargetOptions,
  selectedIds: readonly string[]
): string | null {
  if (new Set(selectedIds).size !== selectedIds.length) {
    return "Selection contains duplicate cards";
  }
  if (selectedIds.length > options.countMax) {
    return "Too many cards were selected";
  }
  let min = Math.min(options.countMin, new Set(options.validTargets).size);
  const slots = options.dualTargets?.slots;
  if (slots?.length) {
    min = Math.min(
      min,
      slots.reduce(
        (sum, slot) =>
          sum + Math.min(slot.countMin, new Set(slot.validIds).size),
        0
      )
    );
  }
  if (selectedIds.length < min) {
    return `Select at least ${min} card${min === 1 ? "" : "s"}`;
  }
  return null;
}

function validateArrangeResponse(
  prompt: Extract<
    PendingPromptState["options"],
    { promptType: "ARRANGE_TOP_CARDS" }
  >,
  action: Extract<GameAction, { type: "ARRANGE_TOP_CARDS" }>
): string | null {
  const revealedIds = prompt.cards.map((card) => card.instanceId);
  const revealed = new Set(revealedIds);
  const requestedKept = action.keptCardInstanceIds?.length
    ? action.keptCardInstanceIds
    : action.keptCardInstanceId
      ? [action.keptCardInstanceId]
      : [];
  const kept = new Set(requestedKept);
  const ordered = new Set(action.orderedInstanceIds);

  if (
    kept.size !== requestedKept.length ||
    ordered.size !== action.orderedInstanceIds.length
  ) {
    return "Arrangement contains duplicate cards";
  }
  if (
    requestedKept.some((id) => !revealed.has(id)) ||
    action.orderedInstanceIds.some((id) => !revealed.has(id))
  ) {
    return "Arrangement contains a card that was not revealed";
  }
  if (requestedKept.some((id) => ordered.has(id))) {
    return "A card cannot be both kept and arranged";
  }

  const validPicks =
    prompt.validTargets === undefined ? revealed : new Set(prompt.validTargets);
  if (requestedKept.some((id) => !validPicks.has(id)))
    return "That card is not a valid pick";
  if (requestedKept.length > (prompt.maxKeep ?? 1))
    return "Too many cards were selected";
  if (
    kept.size + ordered.size !== revealed.size ||
    revealedIds.some((id) => !kept.has(id) && !ordered.has(id))
  ) {
    return "Arrangement must include every revealed card exactly once";
  }
  return null;
}
