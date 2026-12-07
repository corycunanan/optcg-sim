import type { PromptOptions } from "@shared/game-types";
import type { EffectModalOrigin } from "./effect-modal";

/**
 * The battle steps that answer through the top-center effect modal
 * (docs/design/PROMPT-SPEC.md §7). Pure so the defender's and the attacker's
 * views read the same way.
 */
export type BattleStepKind = "BLOCK_STEP" | "COUNTER_STEP";

export type BattleStepRole = "defender" | "attacker";

export interface BattleStepView {
  kind: BattleStepKind;
  role: BattleStepRole;
  origin: EffectModalOrigin;
  headline: string;
  /** The attacker's read-only waiting view (§10): red border, no buttons. */
  waiting: boolean;
}

export function isBattleStepKind(
  phase: string | null | undefined
): phase is BattleStepKind {
  return phase === "BLOCK_STEP" || phase === "COUNTER_STEP";
}

/**
 * Prompts the battle-step modal answers itself. The worker derives a
 * SELECT_BLOCKER prompt for the defender's Block Step; the modal's Confirm
 * (DECLARE_BLOCKER) and Pass answer it, so it never hides that modal.
 */
export function isBattleStepPrompt(
  prompt: PromptOptions | null | undefined
): boolean {
  return prompt?.promptType === "SELECT_BLOCKER";
}

/** Copy for one battle step, by who is looking at it (§7.2, §7.3, §10). */
export function battleStepView(
  kind: BattleStepKind,
  role: BattleStepRole
): BattleStepView {
  const waiting = role === "attacker";
  const origin: EffectModalOrigin = {
    label: kind === "COUNTER_STEP" ? "Battle · Counter Step" : "Battle",
    opponent: waiting,
    cost: false,
  };
  if (kind === "BLOCK_STEP") {
    return {
      kind,
      role,
      origin,
      headline: waiting
        ? "Opponent is choosing"
        : "Block with a [Blocker] Character?",
      waiting,
    };
  }
  return {
    kind,
    role,
    origin,
    headline: waiting
      ? "Opponent is choosing Counters"
      : "Play Counter cards or pass",
    waiting,
  };
}

/** Power with thousands separators: 10000 → "10,000" (§7.4). */
export function formatBattlePower(power: number): string {
  return power.toLocaleString("en-US");
}
