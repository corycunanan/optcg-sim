/**
 * OPT-1107: tell the client that a SELECT_TARGET prompt picks who receives
 * DON!!, with how many DON!! each recipient gets and their state, so it can
 * offer dragging DON!! onto a recipient (PROMPT-SPEC §8).
 *
 * Derived at send time from the frame that owns the prompt, like the other
 * prompt copy, so stored state and the persisted prompt schema are unchanged.
 * Covers the GIVE_DON action and the GIVE_DON cost; the follow-up pick of
 * which opponent DON!! to give (`giveDonIdentity`) is not a recipient pick.
 */
import type { GameState, PendingPromptState } from "../types.js";
import { GIVE_DON_IDENTITY_PREFIX } from "./effect-resolver/actions/don.js";

export function withGiveDonDetail(state: GameState, prompt: PendingPromptState): PendingPromptState {
  if (prompt.options.promptType !== "SELECT_TARGET") return prompt;
  const frame = state.effectStack.find((f) => f.id === prompt.resumeContext) ?? state.effectStack.at(-1);
  if (!frame || frame.giveDonIdentity) return prompt;
  // Saves from before `giveDonIdentity` mark the DON!! pick with a marker in
  // validTargets instead (resume/target.ts still reads it).
  if (frame.validTargets?.some((id) => id.startsWith(GIVE_DON_IDENTITY_PREFIX))) return prompt;

  let giveDon: { amount: number; donState: "ACTIVE" | "RESTED" } | undefined;
  const action = frame.pausedAction;
  if (action?.type === "GIVE_DON") {
    const amount = action.params?.amount ?? 1;
    giveDon = { amount, donState: action.params?.don_state === "RESTED" ? "RESTED" : "ACTIVE" };
  } else {
    const cost = frame.costs?.[frame.currentCostIndex];
    // A GIVE_DON cost always gives active DON!! (cost/resume.ts).
    if (cost?.type === "GIVE_DON" && !frame.costsPaid) {
      giveDon = { amount: typeof cost.amount === "number" ? cost.amount : 1, donState: "ACTIVE" };
    }
  }
  if (!giveDon || giveDon.amount < 1) return prompt;
  return { ...prompt, options: { ...prompt.options, giveDon } };
}
