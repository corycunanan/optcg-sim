/**
 * Action handlers: DRAW, SEARCH_DECK, SEARCH_TRASH_THE_REST, FULL_DECK_SEARCH, DECK_SCRY, MILL
 */

import type { ActionOf, ActionParamsMap, EffectResult } from "../../effect-types.js";
import type {
  CardData,
  GameState,
  PendingEvent,
  PendingPromptState,
  ResumeContext,
} from "../../../types.js";
import type { ActionResult } from "../types.js";
import { EFFECT_SOURCE_SNAPSHOT_REF, getActionParams } from "../../effect-types.js";
import {
  effectSourceController,
  getSearchAndPlayPickLimit,
  promptEffectDescription,
  resolveAmount,
} from "../action-utils.js";
import { isDrawProhibitedByEffect } from "../../prohibitions.js";
import { matchesFilter } from "../../conditions.js";
import { transitionCards } from "../../zone-transition.js";
import { deckTopLookedEvent } from "../../deck-look-events.js";
import { deckRandomStream, shuffleWithEngineContext } from "../../execution-context.js";
import { deckShuffledEvent } from "../../events.js";
import { effectSourceCard } from "../../effect-source.js";

export function executeDraw(
  state: GameState,
  action: ActionOf<"DRAW">,
  sourceCardInstanceId: string,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
  resultRefs: Map<string, EffectResult>,
): ActionResult {
  const events: PendingEvent[] = [];
  const p = getActionParams(action, "DRAW");
  // Dynamic amounts stay in the effect controller's frame; only the drawing
  // player follows the PLAYER target (OP07-090 Morgans: "your opponent draws").
  const amount = resolveAmount(p.amount, resultRefs, state, controller, cardDb);
  if (amount <= 0) return { state, events, succeeded: false };

  const drawer: 0 | 1 =
    action.target?.controller === "OPPONENT"
      ? controller === 0
        ? 1
        : 0
      : controller;
  // OPT-876: CANNOT_DRAW (OP12-099). A prevented draw moves nothing, emits no
  // CARD_DRAWN / DRAW_OUTSIDE_DRAW_PHASE, and is not a failed empty-deck draw.
  // The causing controller is derived from the effect's source card, never the
  // acting `controller`, which an OPPONENT_ACTION wrapper flips (OP06-047).
  // Stateless: every resume path already carries the source instance id.
  const causingController = effectSourceController(state, sourceCardInstanceId, controller, resultRefs);
  if (isDrawProhibitedByEffect(state, drawer, causingController, cardDb)) {
    return { state, events, succeeded: false };
  }
  const player = state.players[drawer];
  const drawCount = Math.min(amount, player.deck.length);
  if (drawCount === 0) return { state, events, succeeded: false };

  const drawn = player.deck.slice(0, drawCount);
  const moved = transitionCards(state, drawn.map((card) => card.instanceId), "HAND");

  // Name the effect's source so the log can say whose effect drew the card.
  const snapshotRef = resultRefs.get(EFFECT_SOURCE_SNAPSHOT_REF);
  const source = effectSourceCard(
    state,
    sourceCardInstanceId,
    snapshotRef?.sourceIdentity ?? snapshotRef?.sourceCardSnapshot
  );
  for (const card of drawn) {
    events.push({
      type: "CARD_DRAWN",
      playerIndex: drawer,
      payload: { cardId: card.cardId, ...(source ? { effectSourceCardId: source.cardId } : {}) },
    });
  }

  if (drawCount > 0) {
    events.push({ type: "DRAW_OUTSIDE_DRAW_PHASE", playerIndex: drawer, payload: { count: drawCount } });
  }

  return {
    state: moved.state,
    events,
    succeeded: true,
    result: {
      targetInstanceIds: moved.transitions.map((transition) => transition.fact.newInstanceId),
      count: moved.transitions.length,
    },
  };
}

export function executeSearchDeck(
  state: GameState,
  action: ActionOf<"SEARCH_DECK">,
  sourceCardInstanceId: string,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
  resultRefs: Map<string, EffectResult>,
): ActionResult {
  const events: PendingEvent[] = [];
  const p_ = getActionParams(action, "SEARCH_DECK");
  const lookAt = p_.look_at ?? 5;
  const filter = p_.filter ?? {};
  const restDest = p_.rest_destination ?? "BOTTOM";

  const p = state.players[controller];
  const topCards = p.deck.slice(0, Math.min(lookAt, p.deck.length));

  if (topCards.length === 0) {
    return { state, events, succeeded: false, result: { targetInstanceIds: [], count: 0 } };
  }

  // Find matching cards (valid picks)
  const matching = topCards.filter((c) => matchesFilter(c, filter, cardDb, state, resultRefs));

  const validTargets = matching.map((c) => c.instanceId);

  const effectDescription = promptEffectDescription(
    state,
    cardDb,
    sourceCardInstanceId,
  ) || "Look at the top cards of your deck.";

  const resumeCtx: ResumeContext = {
    effectSourceInstanceId: sourceCardInstanceId,
    controller,
    pausedAction: action,
    remainingActions: [],
    resultRefs: [...resultRefs.entries()],
    validTargets,
  };
  const pendingPrompt: PendingPromptState = {
    options: {
      promptType: "ARRANGE_TOP_CARDS",
      cards: topCards,
      effectDescription,
      canSendToBottom: restDest.toUpperCase() === "BOTTOM",
      validTargets,
      maxKeep: getSearchAndPlayPickLimit(p_, validTargets.length),
    },
    respondingPlayer: controller,
    resumeContext: resumeCtx,
  };

  events.push(deckTopLookedEvent(controller, topCards));
  return { state, events, succeeded: false, pendingPrompt };
}

export function executeSearchTrashTheRest(
  state: GameState,
  action: ActionOf<"SEARCH_TRASH_THE_REST">,
  sourceCardInstanceId: string,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
  resultRefs: Map<string, EffectResult>,
): ActionResult {
  const events: PendingEvent[] = [];
  const p_ = getActionParams(action, "SEARCH_TRASH_THE_REST");
  const lookAt = p_.look_at ?? 5;
  const filter = p_.filter ?? {};
  const restDest = p_.rest_destination ?? "TRASH";

  const p = state.players[controller];
  const topCards = p.deck.slice(0, Math.min(lookAt, p.deck.length));

  if (topCards.length === 0) {
    return { state, events, succeeded: false, result: { targetInstanceIds: [], count: 0 } };
  }

  // Find matching cards (valid picks)
  const matching = topCards.filter((c) => matchesFilter(c, filter, cardDb, state, resultRefs));

  const validTargets = matching.map((c) => c.instanceId);

  const effectDescription = promptEffectDescription(
    state,
    cardDb,
    sourceCardInstanceId,
  ) || "Look at the top cards of your deck.";

  const resumeCtx: ResumeContext = {
    effectSourceInstanceId: sourceCardInstanceId,
    controller,
    pausedAction: action,
    remainingActions: [],
    resultRefs: [...resultRefs.entries()],
    validTargets,
  };
  const pendingPrompt: PendingPromptState = {
    options: {
      promptType: "ARRANGE_TOP_CARDS",
      cards: topCards,
      effectDescription,
      canSendToBottom: restDest.toUpperCase() === "BOTTOM",
      validTargets,
      restDestination: restDest,
      maxKeep: getSearchAndPlayPickLimit(p_, validTargets.length),
      // Rule 3-5-2: a player may reorder their trash freely, so the order of
      // trashed cards is not a decision.
      ...(restDest.toUpperCase() === "TRASH" ? { restOrderMatters: false } : {}),
    },
    respondingPlayer: controller,
    resumeContext: resumeCtx,
  };

  events.push(deckTopLookedEvent(controller, topCards));
  return { state, events, succeeded: false, pendingPrompt };
}

export function executeMill(
  state: GameState,
  action: ActionOf<"MILL">,
  _sourceCardInstanceId: string,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
  resultRefs: Map<string, EffectResult>
): ActionResult {
  const events: PendingEvent[] = [];
  const p = getActionParams(action, "MILL");
  const amount = resolveAmount(
    p.amount ?? 1,
    resultRefs,
    state,
    controller,
    cardDb
  );
  const player = state.players[controller];
  const millCount = Math.min(amount, player.deck.length);
  if (millCount === 0) return { state, events, succeeded: false };

  const milled = player.deck.slice(0, millCount);
  const moved = transitionCards(
    state,
    milled.map((card) => card.instanceId),
    "TRASH",
    { position: "TOP" },
  );

  events.push({
    type: "CARD_TRASHED",
    playerIndex: controller,
    payload: {
      count: millCount,
      reason: "mill",
      from: "DECK",
      // OPT-1059: trashed cards are public; the board shows their faces.
      cards: moved.transitions.map(({ fact }) => ({
        instanceId: fact.newInstanceId,
        cardId: fact.cardId,
      })),
    },
  });

  // Record the cards actually moved: new trash instance ids plus a snapshot
  // of each printed card, so a later "if the trashed card ..." condition
  // (REVEALED_CARD_PROPERTY via result_ref) reads exactly these cards.
  return {
    state: moved.state,
    events,
    succeeded: true,
    result: {
      targetInstanceIds: moved.transitions.map((transition) => transition.fact.newInstanceId),
      count: moved.transitions.length,
      revealedCards: moved.transitions.map((transition) => ({
        instanceId: transition.fact.newInstanceId,
        cardId: transition.fact.cardId,
        source: "MILL" as const,
        controller: transition.fact.controller,
      })),
    },
  };
}

export function executeFullDeckSearch(
  state: GameState,
  action: ActionOf<"FULL_DECK_SEARCH">,
  sourceCardInstanceId: string,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
  resultRefs: Map<string, EffectResult>,
): ActionResult {
  const events: PendingEvent[] = [];
  const fds = getActionParams(action, "FULL_DECK_SEARCH");
  const filter = fds.filter ?? {};
  const shuffleAfter = fds.shuffle_after ?? true;

  const p = state.players[controller];
  if (p.deck.length === 0) return { state, events, succeeded: false };

  // Find matching cards in entire deck
  const matching = p.deck.filter((c) => matchesFilter(c, filter, cardDb, state, resultRefs));

  const validTargets = matching.map((c) => c.instanceId);

  if (validTargets.length === 0) {
    // No matching cards — still shuffle if required
    if (shuffleAfter) {
      const shuffled = shuffleWithEngineContext(state, p.deck, deckRandomStream(controller));
      const newPlayers = [...state.players] as [typeof state.players[0], typeof state.players[1]];
      newPlayers[controller] = { ...p, deck: shuffled.values };
      events.push(deckShuffledEvent(controller));
      return { state: { ...shuffled.state, players: newPlayers }, events, succeeded: false };
    }
    return { state, events, succeeded: false };
  }

  // Build a prompt for the player to pick from matching cards
  const effectDescription = promptEffectDescription(
    state,
    cardDb,
    sourceCardInstanceId,
  ) || "Search your deck.";

  const resumeCtx: ResumeContext = {
    effectSourceInstanceId: sourceCardInstanceId,
    controller,
    pausedAction: action,
    remainingActions: [],
    resultRefs: [...resultRefs.entries()],
    validTargets,
  };
  const pendingPrompt: PendingPromptState = {
    options: {
      promptType: "ARRANGE_TOP_CARDS",
      cards: matching,
      effectDescription,
      canSendToBottom: false,
      validTargets,
      restOrderMatters: false,
    },
    respondingPlayer: controller,
    resumeContext: resumeCtx,
  };

  return { state, events, succeeded: false, pendingPrompt };
}

export function executeDeckScry(
  state: GameState,
  action: ActionOf<"DECK_SCRY">,
  sourceCardInstanceId: string,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
  resultRefs: Map<string, EffectResult>,
): ActionResult {
  const events: PendingEvent[] = [];
  const p = getActionParams(action, "DECK_SCRY");
  const player = state.players[controller];
  const count = getDeckScryGroupSize(p, player.deck.length);
  if (count === 0) return { state, events, succeeded: false };

  const topCards = player.deck.slice(0, count);
  const destination = getDeckScryDestination(p);

  const effectDescription = promptEffectDescription(
    state,
    cardDb,
    sourceCardInstanceId,
  ) || "Look at the top cards of your deck and rearrange them.";

  // The resume handler (handleArrangeDeckScry) requires the response to be
  // exactly this group, so the looked-at ids ride on the engine-only resume
  // context. The client prompt keeps validTargets empty: nothing is picked.
  const resumeCtx: ResumeContext = {
    effectSourceInstanceId: sourceCardInstanceId,
    controller,
    pausedAction: action,
    remainingActions: [],
    resultRefs: [...resultRefs.entries()],
    validTargets: topCards.map((card) => card.instanceId),
  };
  const pendingPrompt: PendingPromptState = {
    options: {
      promptType: "ARRANGE_TOP_CARDS",
      cards: topCards,
      effectDescription,
      canSendToBottom: destination !== "TOP",
      restDestination: destination,
      validTargets: [], // no picks, just rearranging
      maxKeep: 0,
    },
    respondingPlayer: controller,
    resumeContext: resumeCtx,
  };

  events.push(deckTopLookedEvent(controller, topCards));
  return { state, events, succeeded: false, pendingPrompt };
}

/** Number of cards a DECK_SCRY looks at, capped by the deck size. */
export function getDeckScryGroupSize(
  params: ActionParamsMap["DECK_SCRY"],
  deckSize: number,
): number {
  return Math.max(0, Math.min(params.look_at ?? params.count ?? 5, deckSize));
}

export function getDeckScryDestination(
  params: ActionParamsMap["DECK_SCRY"],
): "TOP" | "BOTTOM" | "TOP_OR_BOTTOM" {
  const normalized = params.destination?.toUpperCase();
  return normalized === "TOP" || normalized === "BOTTOM" ? normalized : "TOP_OR_BOTTOM";
}
