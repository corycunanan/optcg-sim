/**
 * What the waiting player sees while the other player answers a prompt
 * (OPT-1076, PROMPT-SPEC.md §10).
 *
 * The waiting player's snapshot carries no `pendingPrompt` at all — a prompt is
 * a call to act, addressed to its responder — so until now the other client
 * knew only `promptRespondingPlayer`. This module builds the small, redacted
 * view the waiting modal needs, under the §10 table:
 *
 *   - an effect of a card on the field or a played Event: the source card, its
 *     printed effect text and its origin label;
 *   - a Life Trigger decision: nothing but "a decision is pending" (rule
 *     10-1-5-2 — a declined Trigger goes to hand unrevealed, so naming the card
 *     or even the word Trigger would leak it);
 *   - a pick from a hidden zone: nothing about the cards at all. A prompt's
 *     card list holds only the eligible cards, so even its length would tell
 *     the waiting player how many matching cards a hand or deck holds
 *     (OPT-1117);
 *   - the Block and Counter Steps: the battle alone, which both views already
 *     carry.
 *
 * Nothing here is ever derived from a selection in progress: staged picks and
 * drags live in the responder's client and in `blindSlots`, neither of which
 * reaches this module.
 */

import type {
  CardData,
  GameState,
  PendingPromptState,
} from "../types.js";
import type {
  EffectOriginLabel,
  WaitingPromptKind,
  WaitingPromptView,
} from "../../../../shared/game-types.js";
import { findCardInState } from "./state.js";
import { resolvePromptSourceCard } from "./prompt-source.js";

/** Zones both players can see (the same set the event filter uses). */
const PUBLIC_SOURCE_ZONES: ReadonlySet<string> = new Set([
  "LEADER",
  "CHARACTER",
  "STAGE",
  "TRASH",
]);

function originLabelFor(type: string | undefined): EffectOriginLabel {
  switch (type?.toUpperCase()) {
    case "LEADER":
      return "Leader effect";
    case "CHARACTER":
      return "Character effect";
    case "STAGE":
      return "Stage effect";
    case "EVENT":
      return "Event effect";
    default:
      return "Effect";
  }
}

function waitingKind(prompt: PendingPromptState): WaitingPromptKind {
  const options = prompt.options;
  if (options.promptType === "REVEAL_TRIGGER") return "LIFE_TRIGGER";
  if (options.promptType === "SELECT_BLOCKER") return "BATTLE";
  if (options.promptType === "PLAYER_CHOICE" && options.source === "PREGAME") {
    return "DECISION";
  }
  return "EFFECT";
}

/**
 * Build the waiting player's view of the prompt `receivingPlayer` is not
 * answering, or null when there is nothing pending for them to wait on.
 *
 * `state` is the authoritative state: the source card is resolved against it
 * and then kept only when it stands in a public zone.
 */
export function buildWaitingPromptView(
  state: GameState,
  receivingPlayer: 0 | 1,
  cardDb: Map<string, CardData>,
): WaitingPromptView | null {
  const prompt = state.pendingPrompt;
  if (!prompt) return null;
  if (prompt.respondingPlayer === receivingPlayer) return null;

  const kind = waitingKind(prompt);
  const view: WaitingPromptView = {
    ...(prompt.promptId ? { promptId: prompt.promptId } : {}),
    respondingPlayer: prompt.respondingPlayer,
    kind,
  };

  // A Life Trigger decision says only that a decision is pending: no source
  // card, no effect text, no card count (rule 10-1-5-2).
  if (kind === "LIFE_TRIGGER") return view;

  if (kind === "BATTLE" || kind === "DECISION") return view;

  const sourceCard = resolvePromptSourceCard(state, prompt);
  const found = sourceCard ? findCardInState(state, sourceCard.instanceId) : null;
  if (!found || !PUBLIC_SOURCE_ZONES.has(found.card.zone)) {
    // A source the waiting player cannot see leaves them a plain decision.
    return { ...view, kind: "DECISION" };
  }

  const data = cardDb.get(found.card.cardId);
  view.source = {
    instanceId: found.card.instanceId,
    cardId: found.card.cardId,
    originLabel: originLabelFor(data?.type),
    controller: found.card.controller,
  };
  // The printed text of a public card, never the prompt's own description:
  // that line can name cards picked from a hidden zone.
  if (data?.effectText) view.effectText = data.effectText;

  return view;
}
