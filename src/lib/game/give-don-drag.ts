import type { PlayerState, PromptOptions } from "@shared/game-types";

/**
 * Dragging a DON!! onto its recipient when an effect gives DON!! (Prompt
 * Spec §8, OPT-1121). The worker marks a recipient pick with `giveDon`
 * (OPT-1107, PR #898): how many DON!! each recipient gets and in which
 * state. A drag answers the pick only when one DON!! goes to one recipient;
 * gives of 2 or more, or picks of several recipients, stay click-only.
 *
 * The engine chooses which DON!! of that state moves, so any cost-area
 * DON!! of the named state can be dragged, as with the Main Phase give.
 */

type SelectTargetPrompt = Extract<PromptOptions, { promptType: "SELECT_TARGET" }>;

export interface GiveDonDrag {
  donState: "ACTIVE" | "RESTED";
  /** Cost-area DON!! that may be picked up. */
  donIds: ReadonlySet<string>;
  /** The player's own cards a drop answers the prompt with. */
  recipientIds: ReadonlySet<string>;
}

/** Whether the prompt is a give pick a single drag can answer. */
export function isGiveDonDragPrompt(
  prompt: PromptOptions | null | undefined,
): prompt is SelectTargetPrompt & { giveDon: NonNullable<SelectTargetPrompt["giveDon"]> } {
  return (
    !!prompt &&
    prompt.promptType === "SELECT_TARGET" &&
    prompt.giveDon?.amount === 1 &&
    prompt.countMax === 1 &&
    !prompt.blindSelection &&
    !prompt.dualTargets
  );
}

export function giveDonDrag(
  prompt: PromptOptions | null | undefined,
  me: PlayerState | null | undefined,
): GiveDonDrag | null {
  if (!isGiveDonDragPrompt(prompt) || !me) return null;
  const { donState } = prompt.giveDon;
  const donIds = new Set(
    me.donCostArea
      .filter((don) => don.state === donState && !don.attachedTo)
      .map((don) => don.instanceId),
  );
  const valid = new Set(prompt.validTargets);
  const recipientIds = new Set(
    [me.leader, ...me.characters]
      .filter((card): card is NonNullable<typeof card> => !!card && valid.has(card.instanceId))
      .map((card) => card.instanceId),
  );
  if (donIds.size === 0 || recipientIds.size === 0) return null;
  return { donState, donIds, recipientIds };
}
