/**
 * OPT-1179 undo modes (docs/design/UNDO-SPEC.md), driven through a live
 * GameSession: free undo, reveal and turn lines, undo requests, the restored
 * state and the per-player undo view and move redaction.
 */
import { describe, expect, it, vi } from "vitest";
import { GameSession } from "../GameSession.js";
import { SessionTransport } from "../session/transport.js";
import { visibleStateForSpectator } from "../session/visibility.js";
import type { UndoController } from "../session/undo-controller.js";
import type {
  CardData,
  Env,
  GameAction,
  GameEvent,
  GameState,
  LobbyMode,
  ServerMessage,
  UndoMode,
} from "../types.js";
import { CARDS, createBattleReadyState, createTestCardDb } from "./helpers.js";

class Socket {
  sent: string[] = [];
  closed = false;
  attachment: unknown;
  send(message: string) { this.sent.push(message); }
  close() { this.closed = true; }
  serializeAttachment(value: unknown) { this.attachment = value; }
  deserializeAttachment() { return this.attachment; }
  messages(): ServerMessage[] { return this.sent.map((item) => JSON.parse(item)); }
  last<T extends ServerMessage["type"]>(type: T): Extract<ServerMessage, { type: T }> {
    const found = this.messages().filter((m) => m.type === type).at(-1);
    if (!found) throw new Error(`no ${type} message`);
    return found as Extract<ServerMessage, { type: T }>;
  }
}

function durable() {
  const data = new Map<string, unknown>();
  const sockets = new Map<WebSocket, string[]>();
  const storage = {
    get: async (key: string) => structuredClone(data.get(key)),
    put: vi.fn(async (key: string | Record<string, unknown>, value?: unknown) => {
      for (const [k, v] of typeof key === "string" ? [[key, value]] : Object.entries(key)) data.set(k as string, structuredClone(v));
    }),
    delete: vi.fn(async (keys: string[]) => keys.filter((key) => data.delete(key)).length),
    setAlarm: vi.fn(), deleteAlarm: vi.fn(),
  };
  return {
    data, storage,
    acceptWebSocket(ws: WebSocket, tags: string[]) { sockets.set(ws, tags); },
    getWebSockets(tag?: string) { return [...sockets].filter(([ws, tags]) => !(ws as unknown as Socket).closed && (!tag || tags.includes(tag))).map(([ws]) => ws); },
    getTags(ws: WebSocket) { return sockets.get(ws) ?? []; },
  };
}

type Access = {
  gameState: GameState;
  cardDb: Map<string, CardData>;
  gameMode: LobbyMode;
  transport: SessionTransport;
  undo: UndoController;
  persist(): Promise<void>;
  loadFromStorage(): Promise<boolean>;
  webSocketMessage(ws: WebSocket, message: string): Promise<void>;
};

const ENV = { GAME_WORKER_SECRET: "test", NEXTJS_URL: "https://example.test" } as Env;

async function startSession(mode: UndoMode, options: { lobbyMode?: LobbyMode; support?: boolean } = {}) {
  const host = durable();
  const cardDb = createTestCardDb();
  const session = new GameSession(host as unknown as DurableObjectState, ENV) as unknown as Access;
  session.gameState = createBattleReadyState(cardDb);
  session.cardDb = cardDb;
  session.gameMode = options.lobbyMode ?? "PVP";
  await session.persist();
  await session.undo.initialize(mode);
  const sockets = [new Socket(), new Socket()] as const;
  for (const player of [0, 1] as const) {
    session.transport.accept(player, sockets[player] as unknown as WebSocket);
    await session.undo.setClientSupport(player, options.support ?? true);
  }
  const act = async (player: 0 | 1, action: GameAction) => {
    const prompt = session.gameState.pendingPrompt;
    const withPrompt = prompt && "promptId" in action === false && prompt.promptId
      ? { ...action, promptId: prompt.promptId }
      : action;
    await session.webSocketMessage(
      sockets[player] as unknown as WebSocket,
      JSON.stringify({ type: "game:action", action: withPrompt }),
    );
  };
  const rejections = (player: 0 | 1) =>
    sockets[player].messages().filter((m) => m.type === "action:rejected");
  return { host, session, sockets, act, rejections, cardDb };
}

const handCard = (state: GameState, cardId: string) =>
  state.players[0].hand.find((card) => card.cardId === cardId)!;

const undoEvents = (state: GameState) =>
  state.eventLog.filter((event): event is Extract<GameEvent, { type: "UNDO_APPLIED" }> => event.type === "UNDO_APPLIED");

function withoutUndoBookkeeping(state: GameState) {
  return {
    ...state,
    eventLog: state.eventLog.filter((event) => event.type !== "UNDO_APPLIED" && event.type !== "UNDO_DECLINED"),
    executionContext: { ...state.executionContext, idCounter: 0, clockCounter: 0 },
  };
}

describe("OPT-1179 undo modes", () => {
  it("undoes a play freely and flies the card back to the hand", async () => {
    const { session, act, sockets, rejections } = await startSession("ASK_AFTER_REVEAL");
    const before = structuredClone(session.gameState);
    const card = handCard(before, CARDS.VANILLA.id);

    await act(0, { type: "PLAY_CARD", cardInstanceId: card.instanceId });
    expect(rejections(0)).toEqual([]);
    expect(sockets[0].last("game:update").undo).toMatchObject({ mode: "ASK_AFTER_REVEAL", kind: "free", stepLabel: `played ${CARDS.VANILLA.name}` });
    expect(sockets[1].last("game:update").undo).toMatchObject({ kind: "none" });

    await act(0, { type: "UNDO" });
    expect(rejections(0)).toEqual([]);
    expect(withoutUndoBookkeeping(session.gameState)).toEqual(withoutUndoBookkeeping(before));
    const [event] = undoEvents(session.gameState);
    expect(event.payload).toMatchObject({ via: "FREE", stepLabel: `played ${CARDS.VANILLA.name}` });
    expect(event.payload.moves).toContainEqual(expect.objectContaining({
      owner: 0, from: "CHARACTER", to: "HAND", toInstanceId: card.instanceId, cardId: CARDS.VANILLA.id,
    }));
    // Events after the undo keep sorting after everything already sent.
    const lastSeen = Math.max(...before.eventLog.map((e) => e.timestamp));
    expect(event.timestamp).toBeGreaterThan(lastSeen);
    expect(sockets[0].last("game:state").undo).toMatchObject({ kind: "none" });
  });

  it("walks back several steps in order", async () => {
    const { session, act, rejections } = await startSession("UNLIMITED");
    const before = structuredClone(session.gameState);
    await act(0, { type: "ATTACH_DON", targetInstanceId: before.players[0].leader.instanceId, count: 1 });
    await act(0, { type: "PLAY_CARD", cardInstanceId: handCard(before, CARDS.VANILLA.id).instanceId });
    await act(0, { type: "UNDO" });
    expect(session.gameState.players[0].leader.attachedDon).toHaveLength(1);
    await act(0, { type: "UNDO" });
    expect(rejections(0)).toEqual([]);
    expect(withoutUndoBookkeeping(session.gameState)).toEqual(withoutUndoBookkeeping(before));
    const donMove = undoEvents(session.gameState).at(-1)!.payload.moves[0];
    expect(donMove).toMatchObject({ from: "DON_ATTACHED", to: "DON_COST_AREA", fromAttachedTo: before.players[0].leader.instanceId });
    await act(0, { type: "UNDO" });
    expect(rejections(0).at(-1)).toMatchObject({ reason: "Cannot undo right now" });
  });

  it("asks the opponent past a turn change, and a decline changes nothing", async () => {
    const { session, act, sockets, rejections } = await startSession("ASK_AFTER_REVEAL");
    await act(0, { type: "ADVANCE_PHASE" });
    expect(session.gameState.turn.activePlayerIndex).toBe(1);
    const afterEnd = structuredClone(session.gameState);
    expect(sockets[0].last("game:update").undo).toMatchObject({ kind: "ask", reason: "TURN_CHANGED", stepLabel: "ended the phase" });

    await act(0, { type: "UNDO" });
    expect(rejections(0).at(-1)).toMatchObject({ reason: "Cannot undo right now" });

    await act(0, { type: "UNDO_REQUEST" });
    expect(sockets[1].last("game:state").undo?.request).toEqual({ requester: 0, stepLabel: "ended the phase" });
    await act(1, { type: "ADVANCE_PHASE" });
    expect(rejections(1).at(-1)).toMatchObject({ reason: "Waiting for an answer to the undo request" });

    await act(1, { type: "UNDO_RESPONSE", accept: false });
    expect(withoutUndoBookkeeping(session.gameState)).toEqual(withoutUndoBookkeeping(afterEnd));
    expect(session.gameState.eventLog.at(-1)).toMatchObject({ type: "UNDO_DECLINED", playerIndex: 0 });
    expect(sockets[0].last("game:state").undo).toMatchObject({ kind: "ask", request: null });
  });

  it("restores the earlier turn when the opponent accepts", async () => {
    const { session, act, sockets } = await startSession("ASK_AFTER_REVEAL");
    const before = structuredClone(session.gameState);
    await act(0, { type: "ADVANCE_PHASE" });
    await act(0, { type: "UNDO_REQUEST" });
    await act(0, { type: "UNDO_REQUEST_CANCEL" });
    expect(sockets[1].last("game:state").undo?.request).toBeNull();
    await act(0, { type: "UNDO_REQUEST" });
    await act(1, { type: "UNDO_RESPONSE", accept: true });
    expect(session.gameState.turn).toEqual(before.turn);
    expect(undoEvents(session.gameState).at(-1)!.payload.via).toBe("ACCEPTED");
    // Player 1's undone draw hides both ends from player 0.
    const opponentView = sockets[0].last("game:state").state;
    const move = opponentView.eventLog.filter((e) => e.type === "UNDO_APPLIED").at(-1)!.payload as unknown as { moves: Array<Record<string, unknown>> };
    const draw = move.moves.find((m) => m.owner === 1 && m.from === "HAND");
    expect(draw).toMatchObject({ to: "DECK", fromInstanceId: "hidden", toInstanceId: "hidden" });
    expect(draw).not.toHaveProperty("cardId");
    const ownView = sockets[1].last("game:state").state;
    const ownMove = (ownView.eventLog.filter((e) => e.type === "UNDO_APPLIED").at(-1)!.payload as unknown as { moves: Array<Record<string, unknown>> })
      .moves.find((m) => m.owner === 1 && m.from === "HAND");
    expect(ownMove?.fromInstanceId).not.toBe("hidden");
    // A spectator sees both hands but no deck.
    const spectator = visibleStateForSpectator(session.gameState, session.cardDb);
    const watched = (spectator.eventLog.filter((e) => e.type === "UNDO_APPLIED").at(-1)!.payload as unknown as { moves: Array<Record<string, unknown>> })
      .moves.find((m) => m.owner === 1 && m.from === "HAND");
    expect(watched).toMatchObject({ fromInstanceId: ownMove?.fromInstanceId, toInstanceId: "hidden" });
  });

  it("offers no request when a client cannot answer one", async () => {
    const { act, sockets, rejections } = await startSession("ASK_AFTER_REVEAL", { support: false });
    await act(0, { type: "ADVANCE_PHASE" });
    expect(sockets[0].last("game:update").undo).toMatchObject({ kind: "none" });
    await act(0, { type: "UNDO_REQUEST" });
    expect(rejections(0).at(-1)).toMatchObject({ reason: "Cannot ask to undo right now" });
  });

  it("lets either seat undo any step in a solo game", async () => {
    const { session, act, rejections } = await startSession("UNLIMITED", { lobbyMode: "SOLITAIRE" });
    const before = structuredClone(session.gameState);
    await act(0, { type: "ADVANCE_PHASE" });
    await act(1, { type: "UNDO" });
    expect(rejections(1)).toEqual([]);
    expect(session.gameState.turn).toEqual(before.turn);
  });

  it("keeps undo requests off in a game without an undo mode", async () => {
    const { act, rejections } = await startSession("LEGACY");
    await act(0, { type: "UNDO_REQUEST" });
    expect(rejections(0).at(-1)).toMatchObject({ reason: "Undo requests are off in this game" });
  });

  it("reloads the journal and its snapshots after the object restarts", async () => {
    const { host, session, act } = await startSession("UNLIMITED");
    const before = structuredClone(session.gameState);
    await act(0, { type: "PLAY_CARD", cardInstanceId: handCard(before, CARDS.VANILLA.id).instanceId });
    const reloaded = new GameSession(host as unknown as DurableObjectState, ENV) as unknown as Access;
    expect(await reloaded.loadFromStorage()).toBe(true);
    const socket = new Socket();
    reloaded.transport.accept(0, socket as unknown as WebSocket);
    await reloaded.webSocketMessage(socket as unknown as WebSocket, JSON.stringify({ type: "game:action", action: { type: "UNDO" } }));
    expect(socket.messages().filter((m) => m.type === "action:rejected")).toEqual([]);
    expect(reloaded.gameState.players[0].hand).toHaveLength(before.players[0].hand.length);
    expect([...host.data.keys()].filter((key) => key.startsWith("session:undo-snapshot:"))).toEqual([]);
  });
});
