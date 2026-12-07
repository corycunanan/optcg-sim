"use client";

import React from "react";
import type { CardDb } from "@shared/game-types";
import type { BattleStepView } from "@/lib/game/battle-step";
import { promptButtons } from "@/lib/game/prompt-commit";
import { EffectModal } from "./effect-modal";
import { bindPromptButtons } from "./board-effect-modal";
import { BattleLine, type BattleLineSide } from "./battle-line";

export interface BattleStepModalProps {
  view: BattleStepView;
  cardDb: CardDb;
  battleLine: { attacker: BattleLineSide; target: BattleLineSide } | null;
  /** The defender's staged choice is legal: Confirm is enabled. */
  canConfirm: boolean;
  onConfirm: () => void;
  /** Absent while the defender cannot answer (input suppressed). */
  onPass?: () => void;
  hidden: boolean;
  onToggleHidden: () => void;
  /** Counter Step click path: clears the staged card and target. */
  reset?: { onReset: () => void; disabled?: boolean };
}

/**
 * The Block Step and Counter Step in the effect modal (Prompt Spec §7.2,
 * §7.3). The defender gets Pass + Confirm; the attacker gets the waiting
 * view (§10) with the battle line and no buttons.
 */
export function BattleStepModal({
  view,
  cardDb,
  battleLine,
  canConfirm,
  onConfirm,
  onPass,
  hidden,
  onToggleHidden,
  reset,
}: BattleStepModalProps) {
  const actions = view.waiting
    ? []
    : bindPromptButtons(
        promptButtons({ kind: "battle-step", selectionLegal: canConfirm }),
        { Pass: onPass, Confirm: onConfirm }
      );
  return (
    <div data-blocker-selection-control="" data-battle-step={view.kind}>
      <EffectModal
        cardDb={cardDb}
        source={null}
        origin={view.origin}
        headline={view.headline}
        battleLine={
          battleLine ? (
            <BattleLine attacker={battleLine.attacker} target={battleLine.target} />
          ) : undefined
        }
        actions={actions}
        hidden={hidden}
        onToggleHidden={onToggleHidden}
        waiting={view.waiting}
        takeFocus={!view.waiting}
        reset={view.waiting ? undefined : reset}
      />
    </div>
  );
}
