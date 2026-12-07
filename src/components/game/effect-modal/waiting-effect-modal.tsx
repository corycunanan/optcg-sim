"use client";

import React from "react";
import type { CardDb, PlayerState } from "@shared/game-types";
import {
  waitingModalView,
  type WaitingPromptView,
} from "@/lib/game/waiting-prompt";
import { EffectModal } from "./effect-modal";

export interface WaitingEffectModalProps {
  view: WaitingPromptView;
  cardDb: CardDb;
  myIndex: 0 | 1 | null;
  me: PlayerState | null;
  opp: PlayerState | null;
  hidden: boolean;
  onToggleHidden: () => void;
}

/**
 * The waiting player's modal while the opponent answers a prompt
 * (docs/design/PROMPT-SPEC.md §10). It renders only what the worker sent in
 * the waiting view: no buttons except "Look at board", and never the
 * opponent's selection in progress.
 */
export function WaitingEffectModal({
  view,
  cardDb,
  myIndex,
  me,
  opp,
  hidden,
  onToggleHidden,
}: WaitingEffectModalProps) {
  const modal = waitingModalView({ view, cardDb, myIndex, me, opp });
  return (
    <EffectModal
      cardDb={cardDb}
      source={modal.source}
      origin={modal.origin}
      headline={modal.headline}
      effectText={modal.effectText}
      actions={[]}
      hidden={hidden}
      onToggleHidden={onToggleHidden}
      waiting
    />
  );
}
