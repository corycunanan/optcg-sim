"use client";

import type { GameAction, UndoLineReason, UndoView } from "@shared/game-types";
import { TooltipContent, TooltipRoot, TooltipTrigger } from "@/components/ui";
import { GameButton } from "../game-button";

/**
 * OPT-1179 (docs/design/UNDO-SPEC.md §6): the Undo button in the top bar.
 * "Undo" takes the latest step back; "Ask to undo" sends the opponent a
 * request when the step crossed a line; "Withdraw request" takes back your
 * own pending request.
 */
export type UndoButtonState =
  | { kind: "free"; stepLabel: string | null }
  | { kind: "ask"; stepLabel: string | null; reason: string }
  | { kind: "withdraw"; stepLabel: string }
  | null;

const LINE_REASONS: Record<UndoLineReason, string> = {
  REVEAL: "A card was revealed, so your opponent has to agree.",
  OPPONENT_ASKED: "Your opponent was asked to respond, so they have to agree.",
  OPPONENT_ACTED: "Your opponent has acted since, so they have to agree.",
  TURN_CHANGED: "The turn has changed, so your opponent has to agree.",
};

/**
 * What the Undo button shows. A worker without undo modes sends no view;
 * then the old `canUndo` flag decides.
 */
export function resolveUndoButton(
  undo: UndoView | null | undefined,
  canUndo: boolean,
  myIndex: 0 | 1 | null,
): UndoButtonState {
  if (!undo) return canUndo ? { kind: "free", stepLabel: null } : null;
  if (undo.request) {
    return undo.request.requester === myIndex
      ? { kind: "withdraw", stepLabel: undo.request.stepLabel }
      : null;
  }
  if (undo.kind === "free") return { kind: "free", stepLabel: undo.stepLabel ?? null };
  if (undo.kind === "ask") {
    return {
      kind: "ask",
      stepLabel: undo.stepLabel ?? null,
      reason: LINE_REASONS[undo.reason ?? "OPPONENT_ACTED"],
    };
  }
  return null;
}

/** The opponent's request waiting for this player's answer, if any. */
export function incomingUndoRequest(
  undo: UndoView | null | undefined,
  myIndex: 0 | 1 | null,
): { stepLabel: string } | null {
  if (!undo?.request || myIndex === null || undo.request.requester === myIndex) return null;
  return { stepLabel: undo.request.stepLabel };
}

const ACTIONS: Record<NonNullable<UndoButtonState>["kind"], GameAction> = {
  free: { type: "UNDO" },
  ask: { type: "UNDO_REQUEST" },
  withdraw: { type: "UNDO_REQUEST_CANCEL" },
};

const LABELS: Record<NonNullable<UndoButtonState>["kind"], string> = {
  free: "Undo",
  ask: "Ask to undo",
  withdraw: "Withdraw request",
};

function tooltipFor(state: NonNullable<UndoButtonState>): string {
  const step = state.stepLabel ? `Undo: ${state.stepLabel}.` : "Undo your last step.";
  if (state.kind === "ask") return `${step} ${state.reason}`;
  if (state.kind === "withdraw") return `Waiting for your opponent to answer. ${step}`;
  return step;
}

export function UndoNavButton({
  state,
  onAction,
}: {
  state: UndoButtonState;
  onAction: (action: GameAction) => void;
}) {
  if (!state) return null;
  const tooltip = tooltipFor(state);
  return (
    <TooltipRoot>
      <TooltipTrigger asChild>
        <GameButton
          variant={state.kind === "withdraw" ? "ghost" : "secondary"}
          data-testid="board-undo-button"
          data-undo-kind={state.kind}
          aria-label={tooltip}
          onClick={() => onAction(ACTIONS[state.kind])}
        >
          {LABELS[state.kind]}
        </GameButton>
      </TooltipTrigger>
      <TooltipContent side="bottom">{tooltip}</TooltipContent>
    </TooltipRoot>
  );
}
