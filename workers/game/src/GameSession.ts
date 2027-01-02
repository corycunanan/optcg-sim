/**
 * GameSession Durable Object
 *
 * One instance per active game. Holds GameState in memory, accepts WebSocket
 * connections from players and admitted spectators, and serializes all
 * incoming actions through the rules engine pipeline.
 */

import { isAuthorizedBearer } from "../../../shared/bearer-auth.js";
import type {
  CardData,
  ClientMessage,
  Env,
  GameAction,
  GameInitPayload,
  GameState,
  LobbyMode,
  PregameMode,
  ServerMessage,
  PendingPromptState,
} from "./types.js";
import { prepareDecksAndLeaders } from "./engine/setup.js";
import { advancePregame, startPregame } from "./engine/pregame.js";
import { createProductionExecutionContext } from "./engine/execution-context.js";
import { terminateGame } from "./engine/terminal.js";
import {
  readDiscriminant,
  validateGameInitPayload,
  validateClientMessage,
  validateNotifyEndPayload,
} from "./util/validate.js";
import { configureLogger, log } from "./lib/log.js";
import { SessionAuthorizer, type SessionParticipantIdentity } from "./session/authorization.js";
import { openOptionalEffectOnCostPick } from "./session/optional-cost-opening.js";
import { SessionCoordinator } from "./session/coordinator.js";
import {
  DurableObjectSessionStorage,
  SessionRepository,
} from "./session/persistence.js";
import { createResultCallbackFetch } from "./session/result-callback.js";
import { consumePlayerUpgradeBudget } from "./session/player-rate-limit-policy.js";
import { resumePromptLifecycle } from "./session/prompt-lifecycle.js";
import { attemptEngineStep, ENGINE_ERROR_REJECTION } from "./session/engine-error.js";
import { handleSessionExportRequest } from "./session/export.js";
import { handleGameStatusRequest } from "./session/status.js";
import {
  ACTION_RATE_LIMIT_CLOSE_REASON,
  INVALID_MESSAGE_RATE_LIMIT_CLOSE_REASON,
  MAX_CLIENT_MESSAGE_BYTES,
  RATE_LIMIT_CLOSE_CODE,
  SessionRateLimiter,
  UPGRADE_RATE_LIMIT_RESPONSE_BODY,
  getClientMessageByteLength,
} from "./session/rate-limiter.js";
import { SpectatorPolicy } from "./session/spectator-policy.js";
import { SpectatorLifecycle } from "./session/spectator-lifecycle.js";
import { SessionFilteredState } from "./session/filtered-state.js";
import { handleSpectatorRevocationRequest } from "./session/spectator-revocation.js";
import { UndoController, clientSupportsUndoRequests, type UndoHost } from "./session/undo-controller.js";
import { resolveUndoMode } from "./session/undo-journal.js";
import { UndoStore } from "./session/undo-store.js";
import {
  type FilteredStateMessage,
  type FilteredStateRecipient,
  SUPERSEDED_SOCKET_CLOSE_CODE,
  SUPERSEDED_SOCKET_CLOSE_REASON,
  SessionTransport,
} from "./session/transport.js";

export { ACTION_RATE_LIMIT_BURST, ACTION_RATE_LIMIT_CLOSE_REASON,
  ACTION_RATE_LIMIT_REFILL_PER_SECOND, INVALID_MESSAGE_RATE_LIMIT_BURST,
  INVALID_MESSAGE_RATE_LIMIT_CLOSE_REASON, INVALID_MESSAGE_RATE_LIMIT_REFILL_PER_SECOND,
  MAX_CLIENT_MESSAGE_BYTES, RATE_LIMIT_CLOSE_CODE, SPECTATOR_MESSAGE_RATE_LIMIT_BURST,
  SPECTATOR_MESSAGE_RATE_LIMIT_REFILL_PER_SECOND, UPGRADE_RATE_LIMIT_BURST,
  UPGRADE_RATE_LIMIT_REFILL_PER_SECOND, UPGRADE_RATE_LIMIT_RESPONSE_BODY,
  consumeTokenBucket, getClientMessageByteLength, getTokenBucketRetryAfterSeconds,
} from "./session/rate-limiter.js";
export { DISCONNECT_BROADCAST_DEBOUNCE_MS } from "./session/transport.js";
export {
  SPECTATOR_INVALID_SOCKET_CLOSE_REASON,
  SPECTATOR_MESSAGE_RATE_LIMIT_CLOSE_REASON,
  SPECTATOR_UPGRADE_RATE_LIMIT_RESPONSE_BODY,
} from "./session/spectator-policy.js";

const REJOIN_WINDOW_MS = 5 * 60 * 1000;
export class GameSession implements DurableObject {
  private gameState: GameState | null = null;
  private gameMode: LobbyMode = "PVP";
  private pregameMode: PregameMode = "PRIORITY_ROLL";
  private cardDb: Map<string, CardData> | null = null;
  private undoHistory: GameState[] = [];
  /** OPT-366: deterministic priority-roll sequence (test-only). */
  private testPriorityRolls: number[] | null = null;
  private readonly authorizer: SessionAuthorizer;
  private readonly coordinator = new SessionCoordinator({ autoPassUnanswerableBattleSteps: true });
  private readonly repository: SessionRepository;
  private readonly rateLimiter = new SessionRateLimiter();
  private readonly spectatorPolicy: SpectatorPolicy;
  private readonly spectatorLifecycle: SpectatorLifecycle;
  private readonly filteredState: SessionFilteredState;
  private readonly transport: SessionTransport;
  private readonly undo: UndoController;

  constructor(public state: DurableObjectState, public env: Env) {
    const storage = new DurableObjectSessionStorage(state.storage);
    this.authorizer = new SessionAuthorizer(storage, env.GAME_WORKER_SECRET);
    this.repository = new SessionRepository(
      storage,
      {
        nextJsUrl: env.NEXTJS_URL,
        workerSecret: env.GAME_WORKER_SECRET,
      },
      createResultCallbackFetch()
    );
    this.transport = new SessionTransport(state, (playerIndex) =>
      this.handlePlayerAway(playerIndex, "DISCONNECTED")
    );
    this.spectatorPolicy = new SpectatorPolicy(
      this.transport,
      this.rateLimiter,
      storage,
      () => this.gameState?.id
    );
    this.undo = new UndoController(new UndoStore(state.storage), this.undoHost());
    this.filteredState = new SessionFilteredState(
      this.transport,
      () => this.gameState!,
      () => this.cardDb!,
      (player) => this.undo.view(player)
    );
    this.spectatorLifecycle = new SpectatorLifecycle(
      this.spectatorPolicy,
      this.transport,
      this.filteredState,
      () => this.syncAlarm()
    );
    configureLogger(env.LOG_URL);
  }

  /** Loaded game id for error reports (OPT-1063); absent before load. */
  protected get loadedGameId(): string | undefined { return this.gameState?.id; }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Export must bypass load/migration, in-memory state and all game actions.
    if (/^\/game\/[^/]+\/export$/.test(url.pathname)) {
      return handleSessionExportRequest(request, this.env.GAME_WORKER_SECRET, this.state.storage);
    }

    // POST /init — called by Next.js on lobby start
    if (request.method === "POST" && url.pathname.endsWith("/init")) {
      return this.handleInit(request);
    }

    // POST /notify-end — DB already updated (e.g. API fallback concede); sync DO + notify clients
    if (request.method === "POST" && url.pathname.endsWith("/notify-end")) {
      return this.handleNotifyEnd(request);
    }
    if (request.method === "POST" && url.pathname.endsWith("/revoke-spectators")) {
      return handleSpectatorRevocationRequest(
        request, this.env.GAME_WORKER_SECRET,
        this.state.storage, this.transport,
        () => this.syncAlarm()
      );
    }
    if (request.method === "GET" && url.pathname.endsWith("/status")) {
      return handleGameStatusRequest(
        request,
        this.env.GAME_WORKER_SECRET,
        async () => {
          if (!this.gameState) await this.loadFromStorage();
          return this.gameState;
        }
      );
    }

    // GET /ws — WebSocket upgrade
    if (request.headers.get("Upgrade") === "websocket") {
      return this.handleWebSocket(request);
    }

    // GET /cards — return card DB (auth via game token)
    if (request.method === "GET" && url.pathname.endsWith("/cards")) {
      return this.handleGetCards(request);
    }

    return new Response("Not found", { status: 404 });
  }

  // ─── Init ──────────────────────────────────────────────────────────────────

  private async handleInit(request: Request): Promise<Response> {
    let payload: GameInitPayload;
    try {
      payload = validateGameInitPayload(await request.json());
    } catch (err) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : "Invalid payload",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    const { state: prepared, cardDb } = prepareDecksAndLeaders(
      payload,
      createProductionExecutionContext(payload.gameId)
    );

    this.cardDb = cardDb;
    this.gameMode = payload.mode;
    this.pregameMode = payload.pregameMode;
    this.testPriorityRolls = payload.testPriorityRolls ?? null;

    // Enter the configured pregame state machine — optional priority decision,
    // start-of-game effects, hand deal, mulligan decisions, life placement —
    // before the first player's REFRESH.
    const initial = startPregame(prepared, this.pregameMode);
    this.gameState = this.drainPregame(initial);

    // Persist to DO storage so state survives hibernation
    await this.persist();
    await this.undo.initialize(resolveUndoMode(payload.mode, payload.undoMode));
    await this.repository.initializeTokenLedger();

    return new Response(JSON.stringify({ ok: true, gameId: prepared.id }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  /**
   * OPT-366: drive `advancePregame` until it pauses for a prompt or finishes.
   * When the FSM finishes, run the first player's start-of-turn auto-phases
   * (REFRESH → DRAW → DON → MAIN) so they land at MAIN exactly as before.
   */
  private drainPregame(state: GameState): GameState {
    if (!this.cardDb) return state;
    const result = advancePregame(state, this.cardDb, this.testPriorityRolls);
    if (!result.done) return result.state;
    // FSM drained — run normal start-of-turn auto-phases for the first player.
    return this.runStartOfTurnAutoPhases(result.state);
  }

  /** Called from Next.js after a game is finished in Postgres (e.g. disconnected concede). */
  private async handleNotifyEnd(request: Request): Promise<Response> {
    const auth = request.headers.get("Authorization");
    if (!isAuthorizedBearer(auth, this.env.GAME_WORKER_SECRET)) {
      log("auth.failure", {
        reason: "notify_end_bad_secret",
        gameId: this.gameState?.id,
      });
      return new Response("Unauthorized", { status: 401 });
    }

    let body: { winnerIndex: 0 | 1; reason: string };
    try {
      body = validateNotifyEndPayload(await request.json());
    } catch {
      return new Response("Bad request", { status: 400 });
    }

    const { winnerIndex, reason } = body;

    if (!this.gameState) {
      const loaded = await this.loadFromStorage();
      if (!loaded) return new Response("Game not initialized", { status: 404 });
    }

    if (this.gameState!.status !== "IN_PROGRESS") {
      return new Response(JSON.stringify({ ok: true, skipped: true }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    this.gameState = terminateGame(this.gameState!, {
      kind: "EXTERNAL_RESULT",
      winner: winnerIndex as 0 | 1,
      reason,
    });
    await this.persist();

    this.filteredState.broadcastState();
    await this.spectatorLifecycle.broadcastGameOver({
      type: "game:over",
      winner: winnerIndex as 0 | 1,
      reason,
    });
    await this.writeResultToDb();

    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // ─── Card DB ────────────────────────────────────────────────────────────────

  private async handleGetCards(request: Request): Promise<Response> {
    const corsHeaders = { "Access-Control-Allow-Origin": this.env.NEXTJS_URL };

    if (!this.cardDb || !this.gameState) {
      const loaded = await this.loadFromStorage();
      if (!loaded)
        return new Response("Game not initialized", {
          status: 404,
          headers: corsHeaders,
        });
    }

    const url = new URL(request.url);
    const token = url.searchParams.get("token");

    if (!token)
      return new Response("Missing token", {
        status: 401,
        headers: corsHeaders,
      });
    const identity = await this.validateToken(token);
    if (identity === null)
      return new Response("Unauthorized", {
        status: 401,
        headers: corsHeaders,
      });

    return new Response(JSON.stringify(Object.fromEntries(this.cardDb!)), {
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders,
      },
    });
  }

  // ─── WebSocket ─────────────────────────────────────────────────────────────

  private async handleWebSocket(request: Request): Promise<Response> {
    if (!this.gameState) {
      const loaded = await this.loadFromStorage();
      if (!loaded) return new Response("Game not initialized", { status: 404 });
    }

    const url = new URL(request.url);
    const token = url.searchParams.get("token");

    if (!token) {
      return new Response("Missing token", { status: 401 });
    }
    const identity = await this.validateToken(token);
    if (identity === null) {
      return new Response("Unauthorized", { status: 401 });
    }
    if (identity.role === "spectator") {
      const response = await this.spectatorLifecycle.handleUpgrade(identity, true);
      await this.syncAlarm();
      return response;
    }
    const { playerIndex } = identity;

    const upgradeBudget = this.consumeUpgradeBudget(playerIndex);
    if (!upgradeBudget.allowed) {
      return new Response(UPGRADE_RATE_LIMIT_RESPONSE_BODY, {
        status: 429,
        headers: {
          "Retry-After": String(upgradeBudget.retryAfterSeconds),
        },
      });
    }

    await this.undo.setClientSupport(playerIndex, clientSupportsUndoRequests(url));
    const { 0: client, 1: server } = new WebSocketPair();
    this.acceptAuthoritativePlayerSocket(playerIndex, server);

    // Mark player as connected
    this.gameState = this.coordinator.setPlayerPresence(
      this.gameState!,
      playerIndex,
      {
        connected: true,
        awayReason: null,
        rejoinDeadlineAt: null,
      }
    );
    await this.persist();
    await this.syncAlarm();

    // Broadcast updated game state to ALL connected players (including the new socket).
    // This is the only reliable way to keep the `connected` flags in sync on both clients.
    // If we only send game:state to the connecting player, the opponent's client will never
    // learn that this player's connected flag changed to true.
    this.filteredState.broadcastState();
    this.broadcast({ type: "game:player_reconnected", playerIndex });

    // Re-send pending prompt to the reconnecting player if they need to respond
    if (
      this.gameState!.status === "IN_PROGRESS" &&
      this.gameState!.pendingPrompt?.respondingPlayer === playerIndex
    ) {
      this.sendEffectPrompt(this.gameState!.pendingPrompt);
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  // ─── WebSocket message handler (Hibernation API) ───────────────────────────

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    if (getClientMessageByteLength(message) > MAX_CLIENT_MESSAGE_BYTES) {
      log("ws.message_too_large", { maxBytes: MAX_CLIENT_MESSAGE_BYTES });
      if (this.transport.spectatorAttachmentFor(ws)) {
        this.transport.closeSpectatorForCause(
          ws,
          "MESSAGE_TOO_LARGE",
          1009,
          "message too big"
        );
        return;
      }
      try {
        ws.close(1009, "message too big");
      } catch {
        /* ignore */
      }
      return;
    }
    const playerIndex = this.spectatorPolicy.playerIndexForInbound(ws);
    if (playerIndex === null) return;
    await this.coordinator.run(() =>
      this.handleWebSocketMessage(ws, message, playerIndex)
    );
  }

  private async handleWebSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
    playerIndex: 0 | 1
  ): Promise<void> {
    if (!this.gameState || !this.cardDb) {
      await this.loadFromStorage();
    }

    if (!this.isAuthoritativePlayerSocket(ws, playerIndex)) {
      try {
        ws.close(SUPERSEDED_SOCKET_CLOSE_CODE, SUPERSEDED_SOCKET_CLOSE_REASON);
      } catch {
        /* ignore */
      }
      return;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(
        typeof message === "string"
          ? message
          : new TextDecoder().decode(message)
      );
    } catch {
      if (!this.consumeInvalidMessageBudget(playerIndex)) return;
      this.send(ws, { type: "game:error", message: "Invalid message format" });
      return;
    }

    const rawType = readDiscriminant(raw, "type");

    // Leave stays available; action-shaped messages spend gameplay budget before Zod validation.
    // Unknown or malformed envelopes spend a smaller abuse budget.
    if (rawType === "game:action" && !this.consumeActionBudget(playerIndex))
      return;
    if (
      rawType !== "game:action" &&
      rawType !== "game:leave" &&
      !this.consumeInvalidMessageBudget(playerIndex)
    )
      return;

    let clientMsg: ClientMessage;
    try {
      clientMsg = validateClientMessage(raw);
    } catch {
      this.send(ws, { type: "game:error", message: "Invalid message format" });
      return;
    }

    if (clientMsg.type === "game:leave") {
      if (this.gameState?.pregame) {
        await this.handlePregameLeave(playerIndex);
        try {
          ws.close(1000, "left");
        } catch {
          /* ignore */
        }
        return;
      }
      await this.handlePlayerAway(playerIndex, "LEFT", ws);
      try {
        ws.close(1000, "left");
      } catch {
        /* ignore */
      }
      return;
    }

    if (clientMsg.type === "game:action") {
      await this.handleAction(ws, playerIndex, clientMsg.action);
    }
  }

  private consumeActionBudget(playerIndex: 0 | 1): boolean {
    const result = this.rateLimiter.consumeAction(
      this.gameState?.id,
      playerIndex
    );
    if (result.allowed) return true;

    log("ws.action_rate_limited", { gameId: this.gameState?.id, playerIndex });
    const ws = this.getWebSocketForPlayer(playerIndex);
    if (ws) {
      this.send(ws, {
        type: "game:error",
        message: ACTION_RATE_LIMIT_CLOSE_REASON,
      });
      try {
        ws.close(RATE_LIMIT_CLOSE_CODE, ACTION_RATE_LIMIT_CLOSE_REASON);
      } catch {
        /* ignore */
      }
    }
    return false;
  }

  private consumeInvalidMessageBudget(playerIndex: 0 | 1): boolean {
    const result = this.rateLimiter.consumeInvalidMessage(
      this.gameState?.id,
      playerIndex
    );
    if (result.allowed) return true;

    log("ws.invalid_message_rate_limited", {
      gameId: this.gameState?.id,
      playerIndex,
    });
    const ws = this.getWebSocketForPlayer(playerIndex);
    if (ws) {
      this.send(ws, {
        type: "game:error",
        message: INVALID_MESSAGE_RATE_LIMIT_CLOSE_REASON,
      });
      try {
        ws.close(
          RATE_LIMIT_CLOSE_CODE,
          INVALID_MESSAGE_RATE_LIMIT_CLOSE_REASON
        );
      } catch {
        /* ignore */
      }
    }
    return false;
  }

  private consumeUpgradeBudget(playerIndex: 0 | 1): { allowed: boolean; retryAfterSeconds: number } {
    return consumePlayerUpgradeBudget(this.rateLimiter, this.gameState?.id, playerIndex);
  }

  async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string
  ): Promise<void> {
    if (!this.gameState) {
      await this.loadFromStorage();
    }

    void code;
    void reason;
    if (this.spectatorLifecycle.handleClose(ws)) return;

    const playerIndex = this.transport.playerIndexFor(ws);
    if (playerIndex === null || !this.gameState) return;
    if (!this.isAuthoritativePlayerSocket(ws, playerIndex)) return;
    if (!this.gameState.players[playerIndex].connected) return;
    this.transport.scheduleDisconnect(playerIndex);
  }

  async alarm(): Promise<void> {
    if (!this.gameState) await this.loadFromStorage();
    const now = Date.now();
    this.transport.closeExpiredSpectators(now);
    if (!this.gameState || this.gameState.status !== "IN_PROGRESS")
      return this.syncAlarm();
    const expiredPlayers = ([0, 1] as const).filter((playerIndex) => {
      const player = this.gameState!.players[playerIndex];
      return (
        !player.connected &&
        player.rejoinDeadlineAt !== null &&
        player.rejoinDeadlineAt <= now
      );
    });

    if (expiredPlayers.length === 0) {
      await this.syncAlarm();
      return;
    }

    let winner: 0 | 1 | null = null;
    let status: "FINISHED" | "ABANDONED" = "FINISHED";
    let reason = "";

    if (expiredPlayers.length === 2) {
      status = "ABANDONED";
      reason = "Both players failed to rejoin in time";
    } else {
      const awayPlayer = expiredPlayers[0];
      const otherPlayer = awayPlayer === 0 ? 1 : 0;
      if (this.gameState.players[otherPlayer].connected) {
        winner = otherPlayer;
        reason = `Player ${awayPlayer + 1} failed to rejoin in time`;
      } else {
        status = "ABANDONED";
        reason = "Rejoin window expired while both players were away";
      }
    }

    this.gameState = terminateGame(this.gameState, {
      kind: "ABANDONMENT",
      status,
      winner,
      reason,
      cause: "REJOIN_TIMEOUT",
    });

    await this.persist();
    await this.writeResultToDb();
    await this.spectatorLifecycle.broadcastGameOver({
      type: "game:over",
      winner,
      reason,
    });
  }

  // ─── Action handling ───────────────────────────────────────────────────────

  // OPT-1080: an optional effect whose first cost is a pick opens on that pick.
  private openOnCostPick = (state: GameState, cardDb: Map<string, CardData>) => openOptionalEffectOnCostPick(state, cardDb, { drainPregame: (s) => this.drainPregame(s), advanceStartOfTurn: (s) => this.runStartOfTurnAutoPhases(s) });
  private async handleAction(
    ws: WebSocket,
    playerIndex: 0 | 1,
    action: GameAction
  ): Promise<void> {
    if (!this.gameState || !this.cardDb) return;
    const undoRoute = this.undo.route(action);
    if (undoRoute) return undoRoute === "handle" ? this.undo.handleAction(ws, playerIndex, action) : this.rejectAction(ws, action, undoRoute);
    const previousState = this.gameState;
    const previousUndoHistory = this.undoHistory;
    const cardDb = this.cardDb;
    // OPT-929: a throw leaves state and history untouched; the sender is told.
    const attempt = attemptEngineStep(previousState.id, action, () => { const r = this.coordinator.executeAction(previousState, previousUndoHistory, playerIndex, action, cardDb);
      return r.kind === "applied" ? { ...r, state: this.openOnCostPick(r.state, cardDb) } : r; });
    if (!attempt.ok) return this.rejectAction(ws, action, ENGINE_ERROR_REJECTION);
    const result = attempt.value;
    this.gameState = result.state;
    this.undoHistory = result.undoHistory;

    if (result.kind === "reject") {
      this.rejectAction(ws, action, result.reason);
      return;
    }
    if (result.kind === "resume") {
      await this.resumeFromPrompt(ws, playerIndex, action);
      return;
    }
    try {
      await this.persist();
    } catch (error) {
      this.gameState = previousState;
      this.undoHistory = previousUndoHistory;
      log("session.persist_failed", {
        gameId: previousState.id,
        actionType: action.type,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      this.rejectAction(
        ws,
        action,
        "The action could not be saved; game state was not changed"
      );
      return;
    }

    await this.undo.afterStep(previousState, this.gameState, playerIndex, action);
    if (result.kind === "undo") {
      this.filteredState.broadcastState(result.canUndo);
      this.broadcast({
        type: "game:undo",
        playerIndex,
        canUndo: result.canUndo,
      });
      return;
    }

    // Persist result to Postgres before any broadcast that lets clients leave for /lobbies;
    // otherwise GET /api/game/active can still see IN_PROGRESS and block new games.
    if (result.gameOver) {
      this.undoHistory = [];
      await this.writeResultToDb();
      this.broadcastGameUpdate(action, playerIndex, false);
      await this.spectatorLifecycle.broadcastGameOver({
        type: "game:over",
        winner: result.gameOver.winner,
        reason: result.gameOver.reason,
      });
      return;
    }

    this.broadcastGameUpdate(action, playerIndex, result.canUndo);

    // Send prompts if a player input is required
    if (this.gameState.pendingPrompt) {
      this.sendEffectPrompt(this.gameState.pendingPrompt);
    } else {
      this.sendPendingPrompts();
    }
  }

  /**
   * Advance through REFRESH → DRAW → DON → MAIN automatically.
   * Called after init and after each successful action.
   * Returns the state once it reaches a phase that needs player input (MAIN or battle).
   */
  private runStartOfTurnAutoPhases(state: GameState): GameState {
    if (!this.cardDb) return state;
    return this.coordinator.advanceStartOfTurn(state, this.cardDb);
  }

  private async resumeFromPrompt(
    ws: WebSocket,
    playerIndex: 0 | 1,
    action: GameAction
  ): Promise<void> {
    if (!this.gameState || !this.cardDb) return;
    const previousState = this.gameState;
    const previousUndoHistory = this.undoHistory;
    const cardDb = this.cardDb;
    // OPT-929: the reply and the durable REVEAL_TRIGGER prompt surfacing
    // (OPT-963; survives reconnects) run as one engine step. On a throw the
    // prompt state and undo history are kept; history clears only on success.
    const attempt = attemptEngineStep(previousState.id, action, () => {
      const resumed = resumePromptLifecycle(previousState, action, cardDb, {
        drainPregame: (state) => this.drainPregame(state),
        advanceStartOfTurn: (state) => this.runStartOfTurnAutoPhases(state),
      });
      // OPT-1078: an unanswerable Block or Counter Step is passed in this step.
      const skipped = this.coordinator.passSkippedBattleSteps(this.coordinator.surfaceRevealTrigger(resumed.state, cardDb), cardDb);
      return { ...resumed, state: this.openOnCostPick(skipped.state, cardDb), ...(skipped.gameOver ? { gameOver: skipped.gameOver } : {}) };
    });
    if (!attempt.ok) return this.rejectAction(ws, action, ENGINE_ERROR_REJECTION);
    const result = attempt.value;
    this.gameState = result.state;
    this.undoHistory = [];

    try {
      await this.persist();
    } catch (error) {
      this.gameState = previousState;
      this.undoHistory = previousUndoHistory;
      log("session.persist_failed", {
        gameId: previousState.id,
        actionType: action.type,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      this.rejectAction(
        ws,
        action,
        "The response could not be saved; the prompt is still pending"
      );
      return;
    }
    if (!result.responseRejected) await this.undo.afterStep(previousState, this.gameState, playerIndex, action);

    if (result.gameOver) {
      this.undoHistory = [];
      await this.writeResultToDb();
      this.broadcastGameUpdate(action, playerIndex, false);
      await this.spectatorLifecycle.broadcastGameOver({
        type: "game:over",
        winner: result.gameOver.winner,
        reason: result.gameOver.reason,
      });
      return;
    }
    this.broadcastGameUpdate(action, playerIndex);

    // OPT-446: engine-level rejections previously answered with only a
    // game:update echoing the rejected action — the sender couldn't tell
    // rejection from acceptance without diffing state. Surface it explicitly,
    // matching the gate paths.
    if (result.responseRejected) {
      this.rejectAction(ws, action, result.reprompted
        ? "That selection is no longer valid; choose again from the updated prompt"
        : "That prompt response was rejected; the pending prompt is unchanged");
    }

    if (this.gameState.pendingPrompt) {
      this.sendEffectPrompt(this.gameState.pendingPrompt);
    } else {
      this.sendPendingPrompts();
    }
  }

  private rejectAction(
    ws: WebSocket,
    action: GameAction,
    reason: string
  ): void {
    this.send(ws, { type: "action:rejected", action, reason });
  }

  private sendEffectPrompt(prompt: PendingPromptState): void {
    if (this.gameState && this.cardDb) this.transport.sendEffectPrompt(prompt, this.gameState, this.cardDb);
  }

  private sendPendingPrompts(): void {
    if (!this.gameState || !this.cardDb) return;
    this.transport.sendPendingPrompts(this.gameState, this.cardDb);
  }

  // ─── Token validation ──────────────────────────────────────────────────────

  private async validateToken(token: string): Promise<SessionParticipantIdentity | null> {
    return this.authorizer.validate(token, {
      state: this.gameState,
      mode: this.gameMode,
    });
  }

  // ─── Storage ───────────────────────────────────────────────────────────────

  private async persist(): Promise<void> {
    if (!this.gameState || !this.cardDb) return;
    const saved = await this.repository.save({
      state: this.gameState,
      cardDb: this.cardDb,
      mode: this.gameMode,
      pregameMode: this.pregameMode,
      testPriorityRolls: this.testPriorityRolls,
      undoHistory: this.undoHistory,
    });
    this.gameState = saved.state;
    this.undoHistory = saved.undoHistory;
  }

  private async loadFromStorage(): Promise<boolean> {
    const snapshot = await this.repository.load();
    if (!snapshot) return false;
    this.gameState = snapshot.state;
    this.cardDb = snapshot.cardDb;
    this.gameMode = snapshot.mode;
    this.pregameMode = snapshot.pregameMode;
    this.testPriorityRolls = snapshot.testPriorityRolls;
    this.undoHistory = snapshot.undoHistory;
    await this.undo.load();
    return true;
  }

  private async writeResultToDb(): Promise<void> {
    if (!this.gameState) return;
    await this.repository.writeResult(this.gameState);
  }

  // ─── Broadcast helpers ─────────────────────────────────────────────────────

  private broadcast(msg: ServerMessage): void { this.transport.broadcast(msg); }

  /**
   * Send a state-bearing message with one filtered build per player and one
   * lazily shared spectator build. The transport owns recipient isolation.
   */
  private broadcastFilteredState(
    build: (
      filteredState: GameState,
      recipientPlayerIndex: FilteredStateRecipient
    ) => FilteredStateMessage,
    exclude?: WebSocket
  ): void {
    if (!this.gameState || !this.cardDb) return;
    this.filteredState.broadcast(build, exclude);
  }

  /**
   * A game update's state is filtered for every recipient. Its action echo is
   * private to the acting player: prompt responses can contain opaque IDs and
   * ordering from hidden zones that the visible state intentionally omits.
   */
  private broadcastGameUpdate(
    action: GameAction,
    actingPlayerIndex: 0 | 1,
    canUndo?: boolean
  ): void {
    this.broadcastFilteredState((state, recipientPlayerIndex) => ({
      type: "game:update",
      ...(recipientPlayerIndex === actingPlayerIndex ? { action } : {}),
      state,
      ...(canUndo === undefined ? {} : { canUndo }),
    }));
  }

  private send(ws: WebSocket, msg: ServerMessage): void { this.transport.send(ws, msg); }

  private getWebSocketForPlayer(playerIndex: 0 | 1): WebSocket | null { return this.transport.playerSocket(playerIndex); }

  private acceptAuthoritativePlayerSocket(playerIndex: 0 | 1, ws: WebSocket): void { this.transport.accept(playerIndex, ws); }

  private isAuthoritativePlayerSocket(ws: WebSocket, playerIndex: 0 | 1): boolean { return this.transport.isAuthoritative(ws, playerIndex); }

  private async handlePlayerAway(
    playerIndex: 0 | 1,
    reason: "LEFT" | "DISCONNECTED",
    excludeWs?: WebSocket
  ): Promise<void> {
    if (!this.gameState) return;

    this.gameState = this.coordinator.setPlayerPresence(
      this.gameState,
      playerIndex,
      {
        connected: false,
        awayReason: reason,
        rejoinDeadlineAt: Date.now() + REJOIN_WINDOW_MS,
      }
    );
    await this.persist();
    await this.syncAlarm();

    if (excludeWs) {
      this.filteredState.broadcastState(undefined, excludeWs);
      this.transport.broadcastExcept(excludeWs, {
        type: "game:player_disconnected",
        playerIndex,
      });
      return;
    }

    this.filteredState.broadcastState();
    this.broadcast({ type: "game:player_disconnected", playerIndex });
  }

  private async handlePregameLeave(playerIndex: 0 | 1): Promise<void> {
    if (!this.gameState) return;
    const winner: 0 | 1 = playerIndex === 0 ? 1 : 0;
    const reason = `Player ${playerIndex + 1} left during pre-game`;
    this.gameState = terminateGame(this.gameState, {
      kind: "ABANDONMENT",
      status: "FINISHED",
      winner,
      reason,
      cause: "PREGAME_LEAVE",
      clearPregame: true,
    });
    this.undoHistory = [];
    await this.persist();
    await this.writeResultToDb();
    this.filteredState.broadcastState(false);
    await this.spectatorLifecycle.broadcastGameOver({
      type: "game:over",
      winner,
      reason,
    });
  }

  // OPT-1179: what the undo modes need from the session.
  private undoHost(): UndoHost {
    return {
      state: () => this.gameState, cardDb: () => this.cardDb, lobbyMode: () => this.gameMode,
      legacyCanUndo: (player) => this.coordinator.canUndo(this.gameState, this.undoHistory, player),
      paused: (player) => this.coordinator.pauseReason(this.gameState, player) !== null,
      commit: async (state) => {
        const previous = this.gameState;
        this.gameState = state; this.undoHistory = [];
        try { await this.persist(); } catch (error) { this.gameState = previous; throw error; }
      },
      publish: () => {
        this.filteredState.broadcastState();
        if (this.gameState?.pendingPrompt) this.sendEffectPrompt(this.gameState.pendingPrompt); else this.sendPendingPrompts();
      },
      reject: (ws, action, reason) => this.rejectAction(ws, action, reason),
    };
  }

  private async syncAlarm(): Promise<void> {
    if (!this.gameState) return;
    await this.repository.syncAlarm(this.gameState,
      this.transport.nextSpectatorExpiry());
  }
}
