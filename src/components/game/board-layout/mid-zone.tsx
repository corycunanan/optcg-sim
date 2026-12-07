"use client";

import React from "react";
import type { GameAction, PromptOptions } from "@shared/game-types";
import { cn } from "@/lib/utils";
import { FIELD_W, MID_ZONE_H } from "./constants";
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

/** In-board overline (TYPOGRAPHY.md): every turn bar label shares it. */
const BAR_LABEL = "text-base font-semibold tracking-wider uppercase";

/**
 * The phase the turn bar names (OPT-1070): the battle step while a battle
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
  /** The switch's two labels, bottom side first. */
  labels: [string, string];
  /** Whose turn, for screen readers: "Your turn". */
  whose: string;
}

/** The switch's sides (OPT-1070). A spectator sees the two players by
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

/**
 * Whose turn it is, as a two-sided switch (OPT-1070): the thumb sits under
 * YOUR TURN (green) or OPPONENT'S TURN (red) and slides when the turn
 * passes. It reports state; it is not a control.
 */
function TurnSwitch({ sides }: { sides: TurnSides }) {
  const { bottomActive: isMyTurn, labels } = sides;
  return (
    <div
      aria-hidden="true"
      data-testid="turn-switch"
      data-side={isMyTurn ? "you" : "opponent"}
      className="bg-gb-surface-raised relative grid grid-cols-2 rounded-md"
    >
      <span
        data-testid="turn-switch-thumb"
        className={cn(
          "absolute inset-y-0 left-0 w-1/2 rounded-md border transition-transform duration-300 ease-out motion-reduce:transition-none",
          isMyTurn
            ? "bg-gb-accent-green/20 border-gb-accent-green/50 translate-x-0"
            : "bg-gb-accent-red/20 border-gb-accent-red/50 translate-x-full"
        )}
      />
      <span
        className={cn(
          BAR_LABEL,
          "relative px-3 py-1 text-center whitespace-nowrap transition-colors duration-300",
          isMyTurn ? "text-gb-accent-green" : "text-gb-text-dim"
        )}
      >
        {labels[0]}
      </span>
      <span
        className={cn(
          BAR_LABEL,
          "relative px-3 py-1 text-center whitespace-nowrap transition-colors duration-300",
          isMyTurn ? "text-gb-text-dim" : "text-gb-accent-red"
        )}
      >
        {labels[1]}
      </span>
    </div>
  );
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
 * The middle strip (OPT-1070, PROMPT-SPEC §2 "Turn bar"): one full-width
 * bar, whose-turn switch on the left, phase in the center, turn number on
 * the right. The board has no top banner. The turn's own actions (Undo,
 * End phase) sit just left of the turn number.
 */
export const MidZone = React.memo(function MidZone({
  top,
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
  top: number;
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
    <div
      className="absolute flex items-center"
      style={{
        left: 0,
        top,
        width: FIELD_W,
        height: MID_ZONE_H,
      }}
    >
    <div
      role="group"
      aria-label={label}
      data-testid="turn-bar"
      className="bg-gb-surface border-gb-border grid h-12 w-full grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-md border px-2"
    >
      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {promptAnnouncement}
      </p>

      <div className="flex min-w-0 items-center justify-self-start">
        <TurnSwitch sides={sides} />
      </div>

      <span
        aria-hidden="true"
        data-testid="turn-bar-phase"
        className={cn(BAR_LABEL, "text-gb-text-bright whitespace-nowrap")}
      >
        {phaseLabel}
      </span>

      <div className="flex min-w-0 items-center justify-end gap-2 justify-self-end">
        {rejectionReason && (
          <div
            role="status"
            aria-live="polite"
            className="flex min-w-0 items-center gap-2 text-base"
          >
            <span className="text-gb-accent-amber font-semibold" aria-hidden>
              &#x26A1;
            </span>
            <span className="text-gb-text-dim truncate">
              Not available &mdash; {rejectionReason}
            </span>
          </div>
        )}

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

        {canEndPhase && (
          <GameButton
            variant="green"
            size="sm"
            className={IN_BOARD_BTN}
            onClick={() => onAction({ type: "ADVANCE_PHASE" })}
          >
            End {phase} &rarr;
          </GameButton>
        )}

        <span
          aria-hidden="true"
          data-testid="turn-bar-number"
          className={cn(
            BAR_LABEL,
            "text-gb-text-dim shrink-0 whitespace-nowrap tabular-nums"
          )}
        >
          Turn {turnNumber ?? "\u2014"}
        </span>
      </div>
    </div>
    </div>
  );
});
