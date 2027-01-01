"use client";

import React from "react";
import type { GameAction, PromptOptions } from "@shared/game-types";
import { cn } from "@/lib/utils";
import { GameButton } from "../game-button";

export interface BattleInfo {
  attackerName: string;
  attackerPower: number;
  defenderName: string;
  defenderPower: number;
  counterPowerAdded: number;
  battleSubPhase: string;
}

/** Inside-scaled-subtree override for the shared `GameButton` primitive
 *  (OPT-346). Lifts the button text to the in-board `text-base` floor and the
 *  focus ring to `ring-4` so both stay legible at the 1280×640 floor scale.
 *  Chrome consumers (modals) keep the primitive's `text-sm`/`ring-2`. */
const IN_BOARD_BTN = "text-base focus-visible:ring-4";

/** In-board overline (TYPOGRAPHY.md): every turn label shares it. */
const TURN_LABEL = "text-base font-semibold tracking-wider uppercase";

/**
 * The phase the turn controls name (OPT-1070): the battle step while a battle
 * runs ("COUNTER STEP"), else the turn phase ("MAIN PHASE").
 */
export function turnBarPhaseLabel(
  phase: string,
  battleSubPhase: string | null
): string {
  if (battleSubPhase) return battleSubPhase.replace(/_/g, " ");
  if (!phase) return "";
  return `${phase === "DON" ? "DON!!" : phase} PHASE`;
}

function titleCase(label: string): string {
  return label
    .toLowerCase()
    .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase())
    .replace("Don!!", "DON!!");
}

export interface TurnSides {
  /** The bottom side (the viewer, or Player 1 for a spectator) is active. */
  bottomActive: boolean;
  /** The badge's two possible labels, bottom side first. */
  labels: [string, string];
  /** Whose turn, for screen readers: "Your turn". */
  whose: string;
}

/** The turn badge's sides (OPT-1070). A spectator sees the two players by
 *  number, the bottom one first. */
export function turnSides({
  spectator,
  isMyTurn,
  activePlayerIndex,
  bottomPlayerIndex,
}: {
  spectator: boolean;
  isMyTurn: boolean;
  activePlayerIndex: 0 | 1 | null;
  bottomPlayerIndex: 0 | 1;
}): TurnSides {
  if (!spectator) {
    return {
      bottomActive: isMyTurn,
      labels: ["Your turn", "Opponent\u2019s turn"],
      whose: isMyTurn ? "Your turn" : "Opponent's turn",
    };
  }
  const top: 0 | 1 = bottomPlayerIndex === 0 ? 1 : 0;
  return {
    bottomActive: activePlayerIndex === bottomPlayerIndex,
    labels: [`Player ${bottomPlayerIndex + 1}`, `Player ${top + 1}`],
    whose:
      activePlayerIndex === null
        ? "Turn unavailable"
        : `Player ${activePlayerIndex + 1}'s turn`,
  };
}

/** The bar's accessible label: "Your turn, Main Phase, turn 3". */
export function turnBarLabel({
  whose,
  phaseLabel,
  turnNumber,
}: {
  whose: string;
  phaseLabel: string;
  turnNumber: number | null;
}): string {
  return [
    whose,
    phaseLabel ? titleCase(phaseLabel) : null,
    turnNumber === null ? null : `turn ${turnNumber}`,
  ]
    .filter(Boolean)
    .join(", ");
}

export interface BlockerMode {
  selectedBlockerId: string | null;
  onBlock: () => void;
}

export interface TargetSelectionMode {
  effectDescription: string;
  countLabel: string;
  selectedCount: number;
  aggregateLabel: string | null;
  canConfirm: boolean;
  canSkip: boolean;
  onConfirm: () => void;
  onSkip: () => void;
}

export function getPromptAnnouncement(
  activePrompt: PromptOptions | null,
  blockerMode?: BlockerMode,
  targetSelectionMode?: TargetSelectionMode,
  isPromptHidden?: boolean
): string {
  if (targetSelectionMode) {
    return `Action required. ${targetSelectionMode.effectDescription || "Choose targets"}. ${targetSelectionMode.selectedCount} selected.`;
  }
  if (blockerMode) {
    return blockerMode.selectedBlockerId
      ? "Action required. Blocker selected. Confirm block or skip."
      : "Action required. Choose a blocker or skip.";
  }
  if (!activePrompt) return "";

  const promptName = activePrompt.promptType.replace(/_/g, " ").toLowerCase();
  return isPromptHidden
    ? `Action required. ${promptName} prompt hidden. Show the prompt to respond.`
    : `Action required. ${promptName}.`;
}

/**
 * The turn's readouts and actions, at the board's two side edges at mid
 * height. There is no middle strip. Left: a badge naming whose turn it is
 * (green for the viewer, yellow for the opponent) and the turn number.
 * Right, between the two match stat columns: the phase name above the End
 * phase button, which is there only in the viewer's Main Phase. The button's
 * slot keeps its height when empty, so the phase name never moves. Undo,
 * Skip and Show prompt sit to the button's left.
 */
export const TurnControls = React.memo(function TurnControls({
  sides,
  turnNumber,
  phase,
  battleSubPhase,
  canEndPhase,
  activePrompt,
  rejectionReason,
  isPromptHidden,
  onShowPrompt,
  canUndo,
  onAction,
}: {
  sides: TurnSides;
  turnNumber: number | null;
  phase: string;
  battleSubPhase: string | null;
  canEndPhase: boolean;
  activePrompt: PromptOptions | null;
  rejectionReason: string | null;
  isPromptHidden?: boolean;
  onShowPrompt?: () => void;
  canUndo?: boolean;
  onAction: (action: GameAction) => void;
}) {
  const promptAnnouncement = getPromptAnnouncement(
    activePrompt,
    undefined,
    undefined,
    isPromptHidden
  );
  const phaseLabel = turnBarPhaseLabel(phase, battleSubPhase);
  const label = turnBarLabel({ whose: sides.whose, phaseLabel, turnNumber });

  return (
    <div role="group" aria-label={label} data-testid="turn-controls">
      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {promptAnnouncement}
      </p>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-6 z-20 flex -translate-y-1/2 items-center gap-3"
      >
        <span
          data-testid="turn-badge"
          data-side={sides.bottomActive ? "you" : "opponent"}
          className={cn(
            TURN_LABEL,
            "rounded border px-3 py-1 whitespace-nowrap",
            sides.bottomActive
              ? "bg-gb-accent-green/20 border-gb-accent-green/50 text-gb-accent-green"
              : "bg-gb-accent-amber/20 border-gb-accent-amber/50 text-gb-accent-amber"
          )}
        >
          {sides.bottomActive ? sides.labels[0] : sides.labels[1]}
        </span>
        <span
          data-testid="turn-number"
          className={cn(
            TURN_LABEL,
            "text-gb-text-dim whitespace-nowrap tabular-nums"
          )}
        >
          Turn {turnNumber ?? "\u2014"}
        </span>
      </div>

      <div className="pointer-events-none absolute top-1/2 right-6 z-20 flex h-10 -translate-y-1/2 items-center justify-end gap-2">
        <div className="absolute right-0 bottom-full mb-1 flex flex-col items-end gap-2">
          {rejectionReason && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-auto flex max-w-64 items-start gap-2 text-right text-base"
            >
              <span className="text-gb-accent-amber font-semibold" aria-hidden>
                &#x26A1;
              </span>
              <span className="text-gb-text-dim">
                Not available &mdash; {rejectionReason}
              </span>
            </div>
          )}
          <span
            aria-hidden="true"
            data-testid="turn-phase"
            className={cn(TURN_LABEL, "text-gb-text-bright whitespace-nowrap")}
          >
            {phaseLabel}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 whitespace-nowrap">
          {/* Hidden modal prompt indicator */}
          {activePrompt && isPromptHidden && (
            <GameButton
              variant="green"
              size="sm"
              className={IN_BOARD_BTN}
              onClick={onShowPrompt ?? (() => {})}
            >
              Show Prompt
            </GameButton>
          )}

          {/* A prompt the effect modal does not carry yet keeps its Skip. */}
          {activePrompt &&
            !isPromptHidden &&
            activePrompt.promptType !== "REVEAL_TRIGGER" &&
            "optional" in activePrompt &&
            activePrompt.optional && (
              <GameButton
                variant="secondary"
                size="sm"
                className={IN_BOARD_BTN}
                onClick={() => onAction({ type: "PASS" })}
              >
                Skip
              </GameButton>
            )}

          {canUndo && (
            <GameButton
              variant="secondary"
              size="sm"
              className={IN_BOARD_BTN}
              onClick={() => onAction({ type: "UNDO" })}
            >
              Undo
            </GameButton>
          )}
        </div>
        {canEndPhase && (
          <GameButton
            variant="green"
            size="sm"
            className={cn(IN_BOARD_BTN, "pointer-events-auto whitespace-nowrap")}
            onClick={() => onAction({ type: "ADVANCE_PHASE" })}
          >
            End {phase} &rarr;
          </GameButton>
        )}
      </div>
    </div>
  );
});
