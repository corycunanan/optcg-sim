import type {
  GameAction,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import type { TargetCardSelectionState } from "./target-selection";

/**
 * Moving given DON!! between cards in two steps (Prompt Spec §8, OPT-1106).
 * Step 1 stages up to N of the player's given DON!!; step 2 picks the one
 * Character they move to, with a preview of the DON!! under it. Nothing
 * moves before the final Confirm, which sends one REDISTRIBUTE_DON with a
 * transfer per DON!!.
 */

export type RedistributeDonPrompt = Extract<
  PromptOptions,
  { promptType: "REDISTRIBUTE_DON" }
>;

export type DonMoveStep = "pick-don" | "pick-character";

export interface DonMoveState {
  step: DonMoveStep;
  /** Staged DON!! ids, in click order. */
  donIds: string[];
  /** Step 2's chosen recipient. */
  targetId: string | null;
}

export const INITIAL_DON_MOVE: DonMoveState = {
  step: "pick-don",
  donIds: [],
  targetId: null,
};

/** Each given DON!! that may move, mapped to the card it sits under. */
export function movableDon(
  prompt: RedistributeDonPrompt,
  me: PlayerState | null,
): Map<string, string> {
  const hosts = new Set(prompt.validSourceCardIds);
  const byDon = new Map<string, string>();
  if (!me) return byDon;
  for (const card of [me.leader, ...me.characters]) {
    if (!card || !hosts.has(card.instanceId)) continue;
    for (const don of card.attachedDon) byDon.set(don.instanceId, card.instanceId);
  }
  return byDon;
}

/** Why a recipient cannot take the staged DON!!: every one of them is
 * already under it. */
function recipientReason(
  targetId: string,
  donIds: readonly string[],
  hostOf: ReadonlyMap<string, string>,
): string | null {
  if (donIds.length > 0 && donIds.every((id) => hostOf.get(id) === targetId)) {
    return "These DON!! are already under this card";
  }
  return null;
}

export interface DonMoveModel {
  /** Selection state for the current step's candidates (DON!! or cards). */
  byId: Map<string, TargetCardSelectionState>;
  selectedCount: number;
  canConfirm: boolean;
  /** DON!! previewed under the chosen recipient, by card id. */
  previewByCard: Map<string, number>;
}

export function buildDonMoveModel(
  prompt: RedistributeDonPrompt,
  me: PlayerState | null,
  state: DonMoveState,
): DonMoveModel {
  const hostOf = movableDon(prompt, me);
  const byId = new Map<string, TargetCardSelectionState>();
  const previewByCard = new Map<string, number>();
  if (state.step === "pick-don") {
    const full = state.donIds.length >= prompt.maxTransfers;
    for (const id of hostOf.keys()) {
      const selected = state.donIds.includes(id);
      const disabledReason = !selected && full ? "Selection limit reached" : null;
      byId.set(id, {
        selected,
        eligible: !selected && !disabledReason,
        disabledReason,
        offered: true,
      });
    }
    return {
      byId,
      selectedCount: state.donIds.length,
      canConfirm: state.donIds.length >= 1,
      previewByCard,
    };
  }
  for (const id of prompt.validTargetCardIds) {
    const selected = state.targetId === id;
    const disabledReason = selected ? null : recipientReason(id, state.donIds, hostOf);
    byId.set(id, {
      selected,
      eligible: !selected && !disabledReason,
      disabledReason,
      offered: true,
    });
  }
  if (state.targetId) {
    const moving = state.donIds.filter((id) => hostOf.get(id) !== state.targetId);
    if (moving.length > 0) previewByCard.set(state.targetId, moving.length);
  }
  return {
    byId,
    selectedCount: state.targetId ? 1 : 0,
    canConfirm: !!state.targetId,
    previewByCard,
  };
}

/** Clicks a candidate of the current step. */
export function toggleDonMove(
  prompt: RedistributeDonPrompt,
  me: PlayerState | null,
  state: DonMoveState,
  id: string,
): DonMoveState {
  const entry = buildDonMoveModel(prompt, me, state).byId.get(id);
  if (!entry || entry.disabledReason) return state;
  if (state.step === "pick-don") {
    return {
      ...state,
      donIds: entry.selected
        ? state.donIds.filter((donId) => donId !== id)
        : [...state.donIds, id],
    };
  }
  return { ...state, targetId: entry.selected ? null : id };
}

/** The final answer: one transfer per staged DON!! not already there. */
export function donMoveAction(
  prompt: RedistributeDonPrompt,
  me: PlayerState | null,
  state: DonMoveState,
): Extract<GameAction, { type: "REDISTRIBUTE_DON" }> | null {
  if (state.step !== "pick-character" || !state.targetId) return null;
  const hostOf = movableDon(prompt, me);
  const transfers = state.donIds
    .filter((id) => hostOf.has(id) && hostOf.get(id) !== state.targetId)
    .slice(0, prompt.maxTransfers)
    .map((donInstanceId) => ({
      fromCardInstanceId: hostOf.get(donInstanceId)!,
      donInstanceId,
      toCardInstanceId: state.targetId!,
    }));
  return transfers.length > 0 ? { type: "REDISTRIBUTE_DON", transfers } : null;
}

/** Headline and helper line for each step (Prompt Spec §8 table). */
export function donMoveCopy(
  prompt: RedistributeDonPrompt,
  step: DonMoveStep,
  targetZoneLine: string,
): { headline: string; helper: string } {
  const n = prompt.maxTransfers;
  return {
    headline: `Move up to ${n} given DON!!`,
    helper:
      step === "pick-don"
        ? `Select up to ${n} from your given DON!! cards`
        : targetZoneLine,
  };
}

/** Stable identity, so a new prompt never inherits a staged move. */
export function donMoveKey(prompt: RedistributeDonPrompt): string {
  return [
    prompt.validSourceCardIds.join(","),
    prompt.validTargetCardIds.join(","),
    prompt.maxTransfers,
  ].join("|");
}

/**
 * Drag is the second path (Prompt Spec §8, OPT-1107): it moves exactly one
 * DON!! and commits on drop, so it is offered only when one DON!! and one
 * recipient fully answer the prompt. A move of up to 2 or more is staged by
 * clicking instead, so a drop never cuts it short.
 */
export function donMoveDragAllowed(
  prompt: RedistributeDonPrompt | null,
  state: DonMoveState,
): boolean {
  return !!prompt && prompt.maxTransfers === 1 && state.step === "pick-don";
}

/** The cards a dragged DON!! may drop on: every valid recipient but its own
 * card. */
export function donMoveDropTargets(
  prompt: RedistributeDonPrompt,
  me: PlayerState | null,
  donId: string,
): Set<string> {
  const host = movableDon(prompt, me).get(donId);
  if (!host) return new Set();
  return new Set(prompt.validTargetCardIds.filter((id) => id !== host));
}

/** The answer a drop commits, or null when the drop is not a legal move. */
export function donMoveDropAction(
  prompt: RedistributeDonPrompt,
  me: PlayerState | null,
  donId: string,
  toCardId: string,
): Extract<GameAction, { type: "REDISTRIBUTE_DON" }> | null {
  const host = movableDon(prompt, me).get(donId);
  if (!host || !donMoveDropTargets(prompt, me, donId).has(toCardId)) return null;
  return {
    type: "REDISTRIBUTE_DON",
    transfers: [
      { fromCardInstanceId: host, donInstanceId: donId, toCardInstanceId: toCardId },
    ],
  };
}
