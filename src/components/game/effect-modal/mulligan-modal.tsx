"use client";

import React from "react";
import type { CardDb } from "@shared/game-types";
import { MULLIGAN_COPY } from "@/lib/game/mulligan-motion";
import type { MulliganModalMode } from "../board-layout/use-mulligan-fan";
import { EffectModal } from "./effect-modal";

const ORIGIN = { label: MULLIGAN_COPY.origin, opponent: false, cost: false };
const OPPONENT_ORIGIN = { ...ORIGIN, opponent: true };

/**
 * The top-center modal for the opening hand (2026-12-11 redesign). The hand
 * sits in the board-center fan; the modal asks "Keep this hand?" with
 * Confirm (keep) and Mulligan. Unlike every other prompt it has no
 * "Look at board" button (Cory, 2026-12-11): there is nothing on the board
 * yet to look at. Enter confirms, as on every prompt.
 */
export function MulliganModal({
  mode,
  cardDb,
  canAnswer,
  onConfirm,
  onMulligan,
}: {
  mode: MulliganModalMode;
  cardDb: CardDb;
  canAnswer: boolean;
  onConfirm: () => void;
  onMulligan: () => void;
}) {
  if (mode === "waiting") {
    return (
      <EffectModal
        cardDb={cardDb}
        origin={OPPONENT_ORIGIN}
        headline={MULLIGAN_COPY.waitingHeadline}
        actions={[]}
        hidden={false}
        waiting
        takeFocus={false}
      />
    );
  }
  if (mode === "redraw") {
    return (
      <EffectModal
        cardDb={cardDb}
        origin={ORIGIN}
        headline={MULLIGAN_COPY.redrawHeadline}
        actions={[]}
        hidden={false}
        takeFocus={false}
      />
    );
  }
  return (
    <EffectModal
      cardDb={cardDb}
      origin={ORIGIN}
      headline={MULLIGAN_COPY.headline}
      body={
        <p
          className="text-gb-text text-base leading-tight"
          data-testid="mulligan-explainer"
        >
          {MULLIGAN_COPY.explainer}
        </p>
      }
      choices={[
        {
          id: "mulligan",
          label: "Mulligan",
          disabled: !canAnswer,
          onSelect: onMulligan,
        },
      ]}
      actions={[
        {
          word: "Confirm",
          primary: true,
          disabled: !canAnswer,
          onSelect: onConfirm,
        },
      ]}
      hidden={false}
    />
  );
}
