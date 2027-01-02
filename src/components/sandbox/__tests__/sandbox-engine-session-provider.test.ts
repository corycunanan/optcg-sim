// Smoke / field-drift test for the engine-driven sandbox session (OPT-305).
//
// Mirrors the OPT-286 pattern: we don't mount BoardLayout in the node test
// environment, but the production board reads a fixed prop set
// (`BoardLayoutProps`) — that's the *real* drift surface. The test exercises
// the pure pieces of the hook (`hydrateToGameState`, `buildEngineSessionGame`)
// against a real `runPipeline` call, which is exactly what the hook does on
// dispatch — minus React state.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runPipeline } from "@engine/engine/pipeline";
import type {
  GameAction,
  KeywordSet,
  TurnState,
} from "@shared/game-types";
import type { CardData, GameState } from "@engine/types";
import type { BoardLayoutProps } from "@/components/game/board-layout";
import {
  makeCard,
  makeDonStack,
  makeLifeStack,
  playerSlot,
} from "@/lib/sandbox/scenarios/helpers";
import type { PartialGameState } from "@/lib/sandbox/scenarios/types";
import { SANDBOX_CARD_DB } from "@/lib/sandbox/sandbox-card-data";
import { playCharacterRestedScenario } from "@/lib/sandbox/scenarios/playground/play-character-rested";
import {
  applySandboxAction,
  buildEngineSessionGame,
  dispatchSandboxAction,
  hydrateToGameState,
  withSandboxPromptIdentity,
} from "../sandbox-engine-session-provider";

// ─── Fixtures ──────────────────────────────────────────────────────────

function noKeywords(): KeywordSet {
  return {
    rush: false,
    rushCharacter: false,
    doubleAttack: false,
    banish: false,
    blocker: false,
    trigger: false,
    unblockable: false,
  };
}

function makeCardData(id: string, overrides: Partial<CardData> = {}): CardData {
  return {
    id,
    name: id,
    type: "Character",
    color: ["Red"],
    cost: 1,
    power: 2000,
    counter: null,
    life: null,
    attribute: [],
    types: [],
    effectText: "",
    triggerText: null,
    keywords: noKeywords(),
    effectSchema: null,
    imageUrl: null,
    ...overrides,
  };
}

const LEADER_DATA = makeCardData("LEADER-T", {
  type: "Leader",
  cost: null,
  power: 5000,
  life: 5,
});
const CHAR_DATA = makeCardData("CHAR-VANILLA", {
  cost: 1,
  power: 2000,
});

const TURN: TurnState = {
  number: 2,
  activePlayerIndex: 0,
  phase: "MAIN",
  battleSubPhase: null,
  battle: null,
  oncePerTurnUsed: {},
  actionsPerformedThisTurn: [],
  deckHitZeroThisTurn: [false, false],
};

function fixtureState(): PartialGameState {
  return {
    myIndex: 0,
    turn: TURN,
    players: [
      playerSlot({
        playerId: "p0",
        leader: makeCard({
          instanceId: "p0-leader",
          cardId: LEADER_DATA.id,
          zone: "LEADER",
          controller: 0,
        }),
        hand: [
          makeCard({
            instanceId: "p0-char-1",
            cardId: CHAR_DATA.id,
            zone: "HAND",
            controller: 0,
          }),
        ],
        donCostArea: makeDonStack({ count: 1, prefix: "p0-don" }),
        donDeck: makeDonStack({ count: 9, prefix: "p0-don-deck" }),
        life: makeLifeStack({ count: 5, cardId: CHAR_DATA.id, prefix: "p0-life" }),
      }),
      playerSlot({
        playerId: "p1",
        leader: makeCard({
          instanceId: "p1-leader",
          cardId: LEADER_DATA.id,
          zone: "LEADER",
          controller: 1,
        }),
        life: makeLifeStack({ count: 5, cardId: CHAR_DATA.id, prefix: "p1-life" }),
      }),
    ],
  };
}

function fixtureCardDb(): Map<string, CardData> {
  return new Map([
    [LEADER_DATA.id, LEADER_DATA],
    [CHAR_DATA.id, CHAR_DATA],
  ]);
}

// ─── Tests ─────────────────────────────────────────────────────────────

describe("hydrateToGameState", () => {
  it("fills engine-only fields with empty stubs", () => {
    const state = hydrateToGameState(fixtureState());
    expect(state.id).toBe("sandbox");
    expect(state.status).toBe("IN_PROGRESS");
    expect(state.activeEffects).toEqual([]);
    expect(state.prohibitions).toEqual([]);
    expect(state.scheduledActions).toEqual([]);
    expect(state.oneTimeModifiers).toEqual([]);
    expect(state.triggerRegistry).toEqual([]);
    expect(state.effectStack).toEqual([]);
    expect(state.pendingPrompt).toBeNull();
    expect(state.eventLog).toEqual([]);
    expect(state.winner).toBeNull();
    expect(state.winReason).toBeNull();
  });

  it("preserves the partial state's turn and players, adds engine PlayerState fields", () => {
    const state = hydrateToGameState(fixtureState());
    expect(state.turn).toBe(TURN);
    for (const p of state.players) {
      expect(p.removedFromGame).toEqual([]);
      expect(p.deckList).toEqual([]);
      expect(p.connected).toBe(true);
      expect(p.awayReason).toBeNull();
      expect(p.rejoinDeadlineAt).toBeNull();
    }
    expect(state.players[0].playerId).toBe("p0");
    expect(state.players[1].playerId).toBe("p1");
  });

  it("keeps the fixed idCounter for human-readable scenario ids (OPT-891)", () => {
    expect(hydrateToGameState(fixtureState()).executionContext.idCounter).toBe(0);
  });

  it("raises idCounter past allocator-format scenario ids so PLAY_CARD cannot reuse one (OPT-891)", () => {
    const partial = fixtureState();
    partial.players[0].hand[0] = { ...partial.players[0].hand[0], instanceId: "card_00000001" };
    partial.players[0].leader = { ...partial.players[0].leader, instanceId: "card_00000002" };
    const state = hydrateToGameState(partial);
    expect(state.executionContext.idCounter).toBe(2);

    const result = runPipeline(
      state,
      { type: "PLAY_CARD", cardInstanceId: "card_00000001" },
      fixtureCardDb(),
      0,
    );
    expect(result.valid).toBe(true);
    const played = result.state.players[0].characters.find((c) => c !== null);
    // OPT-966 allocates ordinary execution owner ef_00000003 before the
    // play action. The card must use the next identity, never the hydrated
    // hand or leader identities; the completed owner leaves no continuation.
    expect(played?.instanceId).toBe("card_00000004");
    expect(result.state.executionContext.idCounter).toBe(4);
    expect(result.state.effectStack).toEqual([]);
    expect(result.state.players[0].leader.instanceId).toBe("card_00000002");
  });
});

describe("engine-driven dispatch", () => {
  it("PLAY_CARD emits CARD_PLAYED, moves the card hand → characters, grows eventLog", () => {
    const state = hydrateToGameState(fixtureState());
    const cardDb = fixtureCardDb();
    const action: GameAction = {
      type: "PLAY_CARD",
      cardInstanceId: "p0-char-1",
    };

    const result = runPipeline(state, action, cardDb, 0);

    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();

    const cardPlayed = result.state.eventLog.filter(
      (e) => e.type === "CARD_PLAYED",
    );
    expect(cardPlayed.length).toBeGreaterThanOrEqual(1);
    expect(cardPlayed[0].payload.cardId).toBe(CHAR_DATA.id);

    const me = result.state.players[0];
    expect(me.hand).toHaveLength(0);
    const playedChar = me.characters.find((c) => c !== null);
    expect(playedChar).toBeDefined();
    expect(playedChar?.cardId).toBe(CHAR_DATA.id);

    expect(result.state.eventLog.length).toBeGreaterThan(state.eventLog.length);
  });
});

describe("reset semantics", () => {
  it("re-hydrates from the partial scenario state with an empty eventLog", () => {
    // The hook owns no state beyond the engine's GameState; reset is a fresh
    // hydration. Verify a freshly-hydrated state has the original hand and an
    // empty eventLog regardless of any prior dispatch.
    const fresh = hydrateToGameState(fixtureState());
    expect(fresh.eventLog).toEqual([]);
    expect(fresh.players[0].hand).toHaveLength(1);
    expect(fresh.players[0].hand[0]?.instanceId).toBe("p0-char-1");
    expect(fresh.players[0].characters.every((c) => c === null)).toBe(true);
  });
});

describe("buildEngineSessionGame", () => {
  it("allocates prompt identity once and exposes it through the board session model", () => {
    const state = hydrateToGameState(fixtureState());
    state.pendingPrompt = {
      respondingPlayer: 0,
      resumeContext: null,
      options: {
        promptType: "PLAYER_CHOICE",
        effectDescription: "Return 1 DON!! card.",
        choices: [
          { id: "don-return:1:1", label: "Return active DON!!" },
          { id: "don-return:0:1:leader=1", label: "Return attached DON!!" },
        ],
      },
    };

    const first = withSandboxPromptIdentity(state, 0);
    expect(first.gameState.pendingPrompt?.promptId).toBe(
      "sandbox-engine-prompt-1",
    );

    const samePromptUpdate = withSandboxPromptIdentity(
      { ...first.gameState, eventLog: [...first.gameState.eventLog] },
      first.promptSequence,
    );
    expect(samePromptUpdate.gameState.pendingPrompt?.promptId).toBe(
      "sandbox-engine-prompt-1",
    );

    const nextPrompt = withSandboxPromptIdentity(
      {
        ...samePromptUpdate.gameState,
        pendingPrompt: {
          ...state.pendingPrompt,
          promptId: undefined,
        },
      },
      samePromptUpdate.promptSequence,
    );
    expect(nextPrompt.gameState.pendingPrompt?.promptId).toBe(
      "sandbox-engine-prompt-2",
    );

    const game = buildEngineSessionGame(nextPrompt.gameState, {}, 0, () => {});
    expect(game.activePromptId).toBe("sandbox-engine-prompt-2");
  });

  it("populates every BoardLayoutProps field with no runtime undefineds", () => {
    const state = hydrateToGameState(fixtureState());
    const cardDbRecord = {
      [LEADER_DATA.id]: LEADER_DATA,
      [CHAR_DATA.id]: CHAR_DATA,
    };
    const sendAction = () => {};
    const game = buildEngineSessionGame(state, cardDbRecord, 0, sendAction);

    // Type-checking this object is the actual contract: if BoardLayoutProps
    // grows a new field, this assignment fails to compile and the smoke test
    // fails before runtime.
    const props: BoardLayoutProps = {
      me: game.me,
      opp: game.opp,
      myIndex: game.myIndex,
      bottomPlayerIndex: game.myIndex,
      turn: game.turn,
      cardDb: game.cardDb,
      isMyTurn: game.isMyTurn,
      battlePhase: game.battlePhase,
      connectionStatus: game.connectionStatus,
      eventLog: game.eventLog,
      activeEffects: game.gameState.activeEffects,
      activePrompt: game.activePrompt,
      activePromptId: game.activePromptId,
      onAction: game.sendAction,
      onLeave: () => {},
      matchClosed: game.matchClosed,
      canUndo: game.canUndo,
      viewportSize: { width: 1920, height: 1080 },
      outerScale: 1,
    };
    for (const [key, value] of Object.entries(props)) {
      expect(value, `BoardLayoutProps.${key}`).not.toBeUndefined();
    }
  });

  it("threads state.eventLog through both game.eventLog and game.gameState.eventLog", () => {
    const state = hydrateToGameState(fixtureState());
    const game = buildEngineSessionGame(state, {}, 0, () => {});
    expect(game.eventLog).toBe(state.eventLog);
    expect(game.gameState.eventLog).toBe(state.eventLog);
  });

  it("derives me/opp/turn/isMyTurn from myIndex", () => {
    const state = hydrateToGameState(fixtureState());
    const game = buildEngineSessionGame(state, {}, 0, () => {});
    expect(game.myIndex).toBe(0);
    expect(game.me.playerId).toBe("p0");
    expect(game.opp.playerId).toBe("p1");
    expect(game.isMyTurn).toBe(true);
    expect(game.turn).toBe(state.turn);
    expect(game.activePrompt).toBeNull();
  });
});

// ─── Prompt replies (OPT-963, PR #758 F3) ───────────────────────────────────

/** A real engine state with two Trigger windows open and a REVEAL_TRIGGER prompt for player 0 (5b-written corpus). */
function triggerWindowState() {
  const file = JSON.parse(
    readFileSync(
      resolve(__dirname, "../../../../workers/game/src/__tests__/fixtures/opt-963-5b-written-states.json"),
      "utf8"
    )
  ) as { cases: Record<string, { state: Record<string, unknown>; cardDb: Record<string, CardData> }> };
  const entry = file.cases["both-trigger-windows"];
  // The persisted object is the runtime shape plus the schema-version key.
  const { schemaVersion: _version, ...state } = entry.state;
  return { state: state as unknown as GameState, cardDb: new Map(Object.entries(entry.cardDb)) };
}

describe("applySandboxAction routes prompt replies through the prompt lifecycle", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("answers a Trigger window's REVEAL_TRIGGER (the pipeline rejects it as an action)", () => {
    const { state, cardDb } = triggerWindowState();
    const prompt = state.pendingPrompt!;
    expect(prompt.options.promptType).toBe("REVEAL_TRIGGER");
    expect(prompt.respondingPlayer).toBe(0);
    const reply: GameAction = { type: "REVEAL_TRIGGER", reveal: false, promptId: prompt.promptId };
    // The old route: a pipeline action, rejected and silently dropped.
    expect(runPipeline(state, reply, cardDb, 0).valid).toBe(false);
    // The lifecycle route: the window is answered and the next window's prompt surfaces.
    const hand0 = state.players[0].hand.length;
    const next = applySandboxAction(state, reply, cardDb, 0);
    expect(next.players[0].hand).toHaveLength(hand0 + 1);
    expect(next.pendingPrompt?.options.promptType).toBe("REVEAL_TRIGGER");
    expect(next.pendingPrompt?.respondingPlayer).toBe(1);
    const done = applySandboxAction(next, { type: "REVEAL_TRIGGER", reveal: false, promptId: next.pendingPrompt!.promptId }, cardDb, 1);
    expect(done.pendingPrompt).toBeNull();
    expect(done.turn.battle).toBeNull();
    expect(done.effectStack).toEqual([]);
  });

  it("leaves the state unchanged when the reply names another prompt", () => {
    const { state: raw, cardDb } = triggerWindowState();
    const state = withSandboxPromptIdentity(raw, 0).gameState;
    expect(state.pendingPrompt?.promptId).toBe("sandbox-engine-prompt-1");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stale = applySandboxAction(state, { type: "REVEAL_TRIGGER", reveal: false, promptId: "not-this-prompt" }, cardDb, 0);
    expect(stale).toBe(state);
    // OPT-1009: the no-op is reported, not silent.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/^\[sandbox\] REVEAL_TRIGGER reply names a prompt that is no longer pending/);
    expect(warn.mock.calls[0][1]).toMatchObject({
      expectedPromptId: "sandbox-engine-prompt-1",
      givenPromptId: "not-this-prompt",
    });
  });

  it("still sends ordinary actions through the pipeline", () => {
    const { state, cardDb } = triggerWindowState();
    const answered = applySandboxAction(state, { type: "REVEAL_TRIGGER", reveal: false, promptId: state.pendingPrompt!.promptId }, cardDb, 0);
    const finished = applySandboxAction(answered, { type: "REVEAL_TRIGGER", reveal: false, promptId: answered.pendingPrompt!.promptId }, cardDb, 1);
    const ended = applySandboxAction(finished, { type: "ADVANCE_PHASE" }, cardDb, finished.turn.activePlayerIndex);
    expect(ended).not.toBe(finished);
    expect(ended.eventLog.length).toBeGreaterThan(finished.eventLog.length);
  });
});

// ─── OPT-1009: Lim → Crocodile playground flow ─────────────────────────

describe("play-character-rested scenario (OPT-1009)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const cardDb = new Map(Object.entries(SANDBOX_CARD_DB));

  /**
   * Dispatches as `useSandboxEngineSession` does. Replies carry no promptId,
   * exactly as the board sends them (OPT-1043).
   */
  function session() {
    let current = withSandboxPromptIdentity(
      hydrateToGameState(playCharacterRestedScenario.initialState),
      0
    );
    return {
      get state() {
        return current.gameState;
      },
      dispatch(action: GameAction) {
        current = dispatchSandboxAction(current, action, cardDb, 0);
      },
    };
  }

  function activateLim(s: ReturnType<typeof session>) {
    s.dispatch({
      type: "ACTIVATE_EFFECT",
      cardInstanceId: "p0-leader",
      effectId: "activate_add_don_and_play",
    });
    expect(s.state.pendingPrompt?.options.promptType).toBe("OPTIONAL_EFFECT");
    s.dispatch({ type: "PLAYER_CHOICE", choiceId: "activate" });
    expect(s.state.pendingPrompt?.options.promptType).toBe("PLAYER_CHOICE");
    s.dispatch({ type: "PLAYER_CHOICE", choiceId: "choose-value:1" });
    expect(s.state.pendingPrompt?.options.promptType).toBe("SELECT_TARGET");
  }

  it("activates Lim, adds 1 DON!!, and plays Crocodile from hand rested", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = session();
    activateLim(s);
    s.dispatch({
      type: "SELECT_TARGET",
      selectedInstanceIds: ["p0-hand-crocodile"],
    });

    const me = s.state.players[0];
    expect(s.state.pendingPrompt).toBeNull();
    expect(me.hand).toEqual([]);
    const crocodile = me.characters.find((card) => card?.cardId === "OP09-025");
    expect(crocodile?.state).toBe("RESTED");
    // The 3 DON!! paid as the cost, plus the 1 added rested by the effect.
    expect(me.donCostArea.map((don) => don.state)).toEqual([
      "RESTED",
      "RESTED",
      "RESTED",
      "RESTED",
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns and keeps the prompt when the engine rejects a selection", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = session();
    activateLim(s);
    const before = s.state;
    s.dispatch({
      type: "SELECT_TARGET",
      selectedInstanceIds: ["not-a-candidate"],
    });

    expect(s.state.pendingPrompt?.options.promptType).toBe("SELECT_TARGET");
    expect(s.state.players).toBe(before.players);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/^\[sandbox\] SELECT_TARGET reply was rejected by the engine/);
  });
});

describe("sandbox undo (OPT-1179)", () => {
  // Both players need a deck, or the game ends on the next rules check.
  function stateWithDecks(): PartialGameState {
    const partial = fixtureState();
    for (const index of [0, 1] as const) {
      partial.players[index].deck = Array.from({ length: 5 }, (_, i) =>
        makeCard({
          instanceId: `p${index}-deck-${i}`,
          cardId: CHAR_DATA.id,
          zone: "DECK",
          controller: index,
        }),
      );
    }
    return partial;
  }

  it("takes a played card back to the hand and names the move for the fly-back", () => {
    const cardDb = fixtureCardDb();
    const start = { gameState: hydrateToGameState(stateWithDecks()), promptSequence: 0 };
    const played = dispatchSandboxAction(
      start,
      { type: "PLAY_CARD", cardInstanceId: "p0-char-1" },
      cardDb,
      0,
    );
    expect(played.undoStack).toHaveLength(1);
    expect(played.gameState.players[0].hand).toHaveLength(0);
    expect(
      buildEngineSessionGame(played.gameState, {}, 0, vi.fn(), true).canUndo,
    ).toBe(true);

    const undone = dispatchSandboxAction(played, { type: "UNDO" }, cardDb, 0);
    expect(undone.undoStack).toHaveLength(0);
    expect(undone.gameState.players[0].hand.map((c) => c.instanceId)).toEqual(["p0-char-1"]);
    expect(undone.gameState.players[0].characters.every((c) => c === null)).toBe(true);
    const event = undone.gameState.eventLog.at(-1)!;
    expect(event.type).toBe("UNDO_APPLIED");
    if (event.type !== "UNDO_APPLIED") return;
    expect(event.payload.stepLabel).toBe(`played ${CHAR_DATA.name}`);
    expect(event.payload.moves).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: "CHARACTER", to: "HAND", toInstanceId: "p0-char-1" }),
      ]),
    );
    // The undo's event sorts after everything the viewer already saw.
    const lastSeen = played.gameState.eventLog.at(-1)!.timestamp;
    expect(event.timestamp).toBeGreaterThan(lastSeen);
  });

  it("clears the undo history when the game ends", () => {
    const cardDb = fixtureCardDb();
    const start = { gameState: hydrateToGameState(stateWithDecks()), promptSequence: 0 };
    const played = dispatchSandboxAction(
      start,
      { type: "PLAY_CARD", cardInstanceId: "p0-char-1" },
      cardDb,
      0,
    );
    expect(played.undoStack).toHaveLength(1);
    const conceded = dispatchSandboxAction(played, { type: "CONCEDE" }, cardDb, 0);
    expect(conceded.gameState.status).not.toBe("IN_PROGRESS");
    expect(conceded.undoStack).toEqual([]);
    expect(dispatchSandboxAction(conceded, { type: "UNDO" }, cardDb, 0)).toBe(conceded);
  });

  it("does nothing when there is no step to undo", () => {
    const start = { gameState: hydrateToGameState(fixtureState()), promptSequence: 0 };
    expect(dispatchSandboxAction(start, { type: "UNDO" }, fixtureCardDb(), 0)).toBe(start);
  });
});
