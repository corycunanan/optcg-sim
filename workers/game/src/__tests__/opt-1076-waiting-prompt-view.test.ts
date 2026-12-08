/**
 * OPT-1076 — the waiting player's view of the prompt the other player is
 * answering. One case per row of PROMPT-SPEC.md §10, plus the guarantee that
 * nothing of a hidden zone or of a selection in progress travels with it.
 */

import { describe, expect, it } from "vitest";
import type {
  CardData,
  CardInstance,
  GameState,
  PendingPromptState,
  ResumeContext,
} from "../types.js";
import {
  visibleStateForPlayer,
  visibleStateForSpectator,
} from "../session/visibility.js";
import { buildWaitingPromptView } from "../engine/waiting-prompt.js";
import { revealTriggerPromptOptions } from "../engine/damage-frames.js";
import {
  CARDS,
  createBattleReadyState,
  createTestCardDb,
} from "./factories.js";

function battleState(): { state: GameState; cardDb: Map<string, CardData> } {
  const cardDb = createTestCardDb();
  return { state: createBattleReadyState(cardDb), cardDb };
}

function withPrompt(state: GameState, prompt: PendingPromptState): GameState {
  return { ...state, pendingPrompt: prompt };
}

function selectTargetPrompt(
  respondingPlayer: 0 | 1,
  cards: CardInstance[],
  sourceInstanceId: string
): PendingPromptState {
  return {
    options: {
      promptType: "SELECT_TARGET",
      cards,
      validTargets: cards.map((card) => card.instanceId),
      effectDescription: "Select a card",
      countMin: 1,
      countMax: 1,
      ctaLabel: "Confirm",
    },
    respondingPlayer,
    // Only the source id matters to the waiting-prompt view.
    resumeContext: {
      effectSourceInstanceId: sourceInstanceId,
    } as unknown as ResumeContext,
  };
}

function firstCharacter(state: GameState, player: 0 | 1): CardInstance {
  const card = state.players[player].characters.find(
    (character): character is CardInstance => character !== null
  );
  if (!card) throw new Error(`player ${player} has no character`);
  return card;
}

describe("OPT-1076 waiting prompt view — §10 rows", () => {
  it("carries the source card, its effect text and its origin label for a field effect", () => {
    const { state, cardDb } = battleState();
    const source = state.players[1].leader;
    const target = firstCharacter(state, 0);
    const withEffectPrompt = withPrompt(
      state,
      selectTargetPrompt(1, [target], source.instanceId)
    );

    const view = buildWaitingPromptView(withEffectPrompt, 0, cardDb);
    expect(view).toEqual({
      respondingPlayer: 1,
      kind: "EFFECT",
      source: {
        instanceId: source.instanceId,
        cardId: source.cardId,
        originLabel: "Leader effect",
        controller: 1,
      },
    });
  });

  // Track 4's review on PR #907: two prompts in a row from one source card
  // need telling apart on the client.
  it("carries the prompt's id, so back-to-back prompts from one card differ", () => {
    const { state, cardDb } = battleState();
    const source = state.players[1].leader;
    const target = firstCharacter(state, 0);
    const viewFor = (promptId: string) =>
      buildWaitingPromptView(
        withPrompt(state, {
          ...selectTargetPrompt(1, [target], source.instanceId),
          promptId,
        }),
        0,
        cardDb
      );
    expect(viewFor("prompt-1")?.promptId).toBe("prompt-1");
    expect(viewFor("prompt-2")?.promptId).toBe("prompt-2");
  });

  it("names the waiting player's own card when its effect makes the opponent choose", () => {
    const { state, cardDb } = battleState();
    const source = firstCharacter(state, 0);
    const target = firstCharacter(state, 1);
    const view = buildWaitingPromptView(
      withPrompt(state, selectTargetPrompt(1, [target], source.instanceId)),
      0,
      cardDb
    );

    expect(view?.kind).toBe("EFFECT");
    expect(view?.source).toEqual({
      instanceId: source.instanceId,
      cardId: source.cardId,
      originLabel: "Character effect",
      controller: 0,
    });
  });

  it("carries the printed effect text of a source card that has one", () => {
    const { state, cardDb } = battleState();
    const blocker: CardInstance = {
      ...firstCharacter(state, 1),
      cardId: CARDS.BLOCKER.id,
    };
    const players = [...state.players] as GameState["players"];
    players[1] = {
      ...players[1],
      characters: players[1].characters.map((card) =>
        card && card.instanceId === blocker.instanceId ? blocker : card
      ),
    };

    const view = buildWaitingPromptView(
      withPrompt(
        { ...state, players },
        selectTargetPrompt(1, [firstCharacter(state, 0)], blocker.instanceId)
      ),
      0,
      cardDb
    );
    expect(view?.effectText).toBe(CARDS.BLOCKER.effectText);
  });

  it("tells the waiting player nothing but that a decision is pending for a Life Trigger", () => {
    const { state, cardDb } = battleState();
    const lifeCard = state.players[1].life[0];
    const view = buildWaitingPromptView(
      withPrompt(state, {
        options: revealTriggerPromptOptions(lifeCard, 1, cardDb),
        respondingPlayer: 1,
        resumeContext: "frame-1",
      }),
      0,
      cardDb
    );

    expect(view).toEqual({ respondingPlayer: 1, kind: "LIFE_TRIGGER" });
    expect(JSON.stringify(view)).not.toContain(lifeCard.cardId);
    expect(JSON.stringify(view)).not.toContain("Trigger");
  });

  it("tells nothing of a pick from a hidden zone: no faces, no count (OPT-1117)", () => {
    const { state, cardDb } = battleState();
    const handCards = state.players[1].hand.slice(0, 3);
    expect(handCards.length).toBe(3);
    const view = buildWaitingPromptView(
      withPrompt(
        state,
        selectTargetPrompt(1, handCards, state.players[1].leader.instanceId)
      ),
      0,
      cardDb
    );

    expect(view).not.toHaveProperty("faceDownCount");
    const serialized = JSON.stringify(view);
    for (const card of handCards) {
      expect(serialized).not.toContain(card.cardId);
      expect(serialized).not.toContain(card.instanceId);
    }
  });

  it("carries only the battle for the Block Step", () => {
    const { state, cardDb } = battleState();
    const blockerCandidate = firstCharacter(state, 1);
    const view = buildWaitingPromptView(
      withPrompt(state, {
        options: {
          promptType: "SELECT_BLOCKER",
          validTargets: [blockerCandidate.instanceId],
          optional: true,
          timeoutMs: 30000,
        },
        respondingPlayer: 1,
        resumeContext: null,
      }),
      0,
      cardDb
    );

    expect(view).toEqual({ respondingPlayer: 1, kind: "BATTLE" });
  });

  it("carries only that a decision is pending for a pregame decision", () => {
    const { state, cardDb } = battleState();
    const view = buildWaitingPromptView(
      withPrompt(state, {
        options: {
          promptType: "PLAYER_CHOICE",
          source: "PREGAME",
          choices: [
            { id: "keep", label: "Keep" },
            { id: "mulligan", label: "Mulligan" },
          ],
          effectDescription: "Keep this hand?",
        } as PendingPromptState["options"],
        respondingPlayer: 1,
        resumeContext: null,
      }),
      0,
      cardDb
    );

    expect(view).toEqual({ respondingPlayer: 1, kind: "DECISION" });
  });

  it("falls back to a plain decision when the source card is in a hidden zone", () => {
    const { state, cardDb } = battleState();
    const hiddenSource = state.players[1].hand[0];
    const view = buildWaitingPromptView(
      withPrompt(
        state,
        selectTargetPrompt(
          1,
          [firstCharacter(state, 0)],
          hiddenSource.instanceId
        )
      ),
      0,
      cardDb
    );

    expect(view).toEqual({ respondingPlayer: 1, kind: "DECISION" });
    expect(JSON.stringify(view)).not.toContain(hiddenSource.cardId);
  });

  it("names a source card in the trash: a played Event is public", () => {
    const { state, cardDb } = battleState();
    const event: CardInstance = {
      ...state.players[1].hand[0],
      instanceId: "played-event-1",
      cardId: CARDS.EVENT_COUNTER.id,
      zone: "TRASH",
      controller: 1,
    };
    const players = [...state.players] as GameState["players"];
    players[1] = { ...players[1], trash: [event, ...players[1].trash] };

    const view = buildWaitingPromptView(
      withPrompt(
        { ...state, players },
        selectTargetPrompt(1, [firstCharacter(state, 0)], event.instanceId)
      ),
      0,
      cardDb
    );

    expect(view?.kind).toBe("EFFECT");
    expect(view?.source?.originLabel).toBe("Event effect");
    expect(view?.source?.cardId).toBe(CARDS.EVENT_COUNTER.id);
  });
});

describe("OPT-1117 waiting prompt view — independent of the hidden cards", () => {
  // A prompt's card list holds only the eligible cards, so any number or
  // identity read from it would tell the waiting player how many matching
  // cards the responder's hand or deck holds.
  function viewWith(zone: "HAND" | "DECK", eligible: number) {
    const { state, cardDb } = battleState();
    const pool = zone === "HAND" ? state.players[1].hand : state.players[1].deck;
    expect(pool.length).toBeGreaterThanOrEqual(3);
    const cards = pool.slice(0, eligible);
    const prompt = {
      ...selectTargetPrompt(1, cards, state.players[1].leader.instanceId),
      promptId: "prompt-1",
    };
    const prompted = withPrompt(state, prompt);
    return {
      direct: buildWaitingPromptView(prompted, 0, cardDb),
      snapshot: visibleStateForPlayer(prompted, cardDb, 0).waitingPrompt,
      spectator: visibleStateForSpectator(prompted, cardDb),
    };
  }

  it.each(["HAND", "DECK"] as const)(
    "a filtered pick from the %s gives the same waiting view for 1 or 3 matches",
    (zone) => {
      const one = viewWith(zone, 1);
      const three = viewWith(zone, 3);

      expect(one.direct).toEqual(three.direct);
      expect(one.snapshot).toEqual(three.snapshot);
      expect(one.direct).toEqual({
        promptId: "prompt-1",
        respondingPlayer: 1,
        kind: "EFFECT",
        source: expect.objectContaining({ controller: 1 }),
        ...(one.direct?.effectText ? { effectText: one.direct.effectText } : {}),
      });
    }
  );

  it("gives a spectator no waiting view and no battle preview", () => {
    const { spectator } = viewWith("DECK", 3);
    expect(spectator).not.toHaveProperty("waitingPrompt");
    expect(spectator).not.toHaveProperty("battlePreview");
  });
});

describe("OPT-1076 waiting prompt view — transport", () => {
  it("rides on the waiting player's snapshot only", () => {
    const { state, cardDb } = battleState();
    const withEffectPrompt = withPrompt(
      state,
      selectTargetPrompt(
        1,
        [firstCharacter(state, 0)],
        state.players[1].leader.instanceId
      )
    );

    const waiting = visibleStateForPlayer(withEffectPrompt, cardDb, 0);
    const responder = visibleStateForPlayer(withEffectPrompt, cardDb, 1);

    expect(waiting.waitingPrompt?.respondingPlayer).toBe(1);
    expect(waiting.pendingPrompt).toBeNull();
    expect(responder.waitingPrompt).toBeUndefined();
    expect(responder.pendingPrompt).not.toBeNull();
  });

  it("is absent with no prompt pending", () => {
    const { state, cardDb } = battleState();
    expect(buildWaitingPromptView(state, 0, cardDb)).toBeNull();
    expect(
      visibleStateForPlayer(state, cardDb, 0).waitingPrompt
    ).toBeUndefined();
  });

  it("carries no valid-target list and no staged selection", () => {
    const { state, cardDb } = battleState();
    const target = firstCharacter(state, 0);
    const prompt = selectTargetPrompt(
      1,
      [target],
      state.players[1].leader.instanceId
    );
    const view = buildWaitingPromptView(withPrompt(state, prompt), 0, cardDb);

    expect(view).not.toHaveProperty("validTargets");
    expect(view).not.toHaveProperty("cards");
    expect(Object.keys(view ?? {}).sort()).toEqual([
      "kind",
      "respondingPlayer",
      "source",
    ]);
  });
});
