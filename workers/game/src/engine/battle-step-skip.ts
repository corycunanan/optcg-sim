/**
 * Skipping a battle step nobody can answer (OPT-1078).
 *
 * The engine stops asking a defender who has nothing they could do, but only
 * when the reason is public (PROMPT-SPEC.md §7.2, §7.3, §9):
 *
 *   - the Block Step, when the defender has no [Blocker] that can be used.
 *     Blockers stand on the field, so this reveals nothing.
 *   - the Counter Step, when the defender has 0 cards in hand. Hand size is
 *     public; what is in the hand is not, so 1 card is always asked about,
 *     whatever that card is.
 *
 * The skip is an automatic PASS, taken only once the step is reached with no
 * prompt pending and no effect-stack work left, so effects that fire between
 * the steps ("when this card is attacked") resolve in order first.
 */

import type { CardData, GameState } from "../types.js";
import { getBlockerCandidateIds } from "./blocker-candidates.js";

export interface SkippableBattleStep {
  /** The player whose PASS is being taken for them. */
  defender: 0 | 1;
  /** Event-log detail for the "Auto-resolved" line. */
  detail: string;
}

/**
 * The battle step that can be skipped right now, or null. `state` must be
 * settled: no pending prompt and no effect-stack frames.
 */
export function skippableBattleStep(
  state: GameState,
  cardDb: Map<string, CardData>,
): SkippableBattleStep | null {
  if (state.status !== "IN_PROGRESS") return null;
  if (state.pendingPrompt) return null;
  if (state.effectStack.length > 0) return null;
  if (!state.turn.battle) return null;

  const defender: 0 | 1 = state.turn.activePlayerIndex === 0 ? 1 : 0;

  if (state.turn.battleSubPhase === "BLOCK_STEP") {
    if (getBlockerCandidateIds(state, cardDb).length > 0) return null;
    return { defender, detail: "Block Step skipped: no [Blocker] to activate" };
  }

  if (state.turn.battleSubPhase === "COUNTER_STEP") {
    if (state.players[defender].hand.length > 0) return null;
    return { defender, detail: "Counter Step skipped: no cards in hand" };
  }

  return null;
}
