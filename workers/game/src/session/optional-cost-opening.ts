/**
 * OPT-1080 (PROMPT-SPEC §4, §6.4): an optional effect whose first cost is a
 * pick opens on that pick. The live session answers the engine's
 * "Use this effect?" step with accept on the player's behalf, in the same
 * step, and marks the cost frame so Skip on the pick declines the effect
 * (rule 8-3-1-4) through the same path as declining the yes/no step, which
 * keeps an unused [Once Per Turn] (rule 10-2-13).
 *
 * It runs at the session layer, like OPT-1078's battle-step pass, so the
 * engine's two-step flow, its tests and the pinned writer and replay corpora
 * are unchanged. GameSession is the only caller.
 */
import type { CardData, GameState } from "../types.js";
import { costOpensWithPick } from "../engine/effect-resolver/cost-handler.js";
import { resumePromptLifecycle, type PromptLifecycleServices } from "./prompt-lifecycle.js";

// Prompt shapes whose Skip the client sends as a decline (PASS or
// PLAYER_CHOICE "skip"). Others, such as ARRANGE_TOP_CARDS, have no way to
// decline, so the yes/no step stays in front of them.
const DECLINABLE_PICKS = new Set(["SELECT_TARGET", "PLAYER_CHOICE"]);

export function openOptionalEffectOnCostPick(
  state: GameState,
  cardDb: Map<string, CardData>,
  services: PromptLifecycleServices,
): GameState {
  const prompt = state.pendingPrompt;
  const top = state.effectStack.at(-1);
  if (!prompt || prompt.options.promptType !== "OPTIONAL_EFFECT") return state;
  if (!top || top.phase !== "AWAITING_OPTIONAL_RESPONSE" || prompt.resumeContext !== top.id) return state;
  // Only an effect-level "you may" with an unpaid first cost that is certain
  // to ask; action-level optional clauses carry no costs.
  if (top.costsPaid || top.currentCostIndex !== 0 || !top.costs[0] || !costOpensWithPick(top.costs[0])) {
    return state;
  }

  const accepted = resumePromptLifecycle(
    state,
    { type: "PLAYER_CHOICE", choiceId: "accept", promptId: prompt.promptId },
    cardDb,
    services,
  );
  if (accepted.responseRejected) return state;
  const next = accepted.state;
  const opening = next.effectStack.at(-1);
  // The accept must stop on the first cost's own pick, with nothing paid.
  // Anything else (the cost paid itself, the effect resolved) means the
  // player was not asked, so keep the yes/no step instead.
  if (
    !next.pendingPrompt ||
    !DECLINABLE_PICKS.has(next.pendingPrompt.options.promptType) ||
    next.pendingPrompt.respondingPlayer !== prompt.respondingPlayer ||
    !opening ||
    opening.costsPaid ||
    opening.currentCostIndex !== 0 ||
    next.pendingPrompt.resumeContext !== opening.id
  ) {
    return state;
  }
  return {
    ...next,
    effectStack: [...next.effectStack.slice(0, -1), { ...opening, costDeclineAbandonsEffect: true }],
  };
}
