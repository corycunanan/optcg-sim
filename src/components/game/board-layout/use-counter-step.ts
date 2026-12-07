"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  CardDb,
  GameAction,
  PlayerState,
  TurnState,
} from "@shared/game-types";
import {
  counterAction,
  counterNeedsTarget,
  counterUsability,
} from "@/lib/game/counter-step";
import type { TargetCardSelectionState } from "@/lib/game/target-selection";

interface Staged {
  battleId: string;
  cardInstanceId: string;
  targetInstanceId: string | null;
}

/**
 * The Counter Step's click path (Prompt Spec §7.3): select a Counter card in
 * the hand, select its target on the board, then Confirm (Enter). The drag
 * path does not pass through here; both send the same action.
 *
 * Targets offered: the attacked card. Other cards of the defender join with
 * the off-target confirmation (OPT-1101).
 */
export function useCounterStep({
  active,
  battle,
  me,
  cardDb,
  stageCounterGranted,
  onCommit,
}: {
  /** The defender can play Counters now. */
  active: boolean;
  battle: TurnState["battle"] | null;
  me: PlayerState | null;
  cardDb: CardDb;
  stageCounterGranted: boolean;
  onCommit: (action: GameAction) => void;
}) {
  const [staged, setStaged] = useState<Staged | null>(null);
  const battleId = battle?.battleId ?? null;
  const card =
    active && staged && staged.battleId === battleId
      ? (me?.hand.find((c) => c.instanceId === staged.cardInstanceId) ?? null)
      : null;
  const data = card ? cardDb[card.cardId] : undefined;
  const needsTarget = counterNeedsTarget(data);
  const targetInstanceId = card ? (staged?.targetInstanceId ?? null) : null;
  const offeredTargets = useMemo(
    () =>
      card && needsTarget && battle ? [battle.targetInstanceId] : [],
    [card, needsTarget, battle]
  );

  const toggleCard = useCallback(
    (instanceId: string) => {
      if (!active || !battleId || !me) return;
      const hand = me.hand.find((c) => c.instanceId === instanceId);
      if (!hand) return;
      const usable = counterUsability(hand, cardDb[hand.cardId], {
        stageCounterGranted,
        availableDon: me.donCostArea.filter(
          (don) => don.state === "ACTIVE" && !don.attachedTo
        ).length,
      }).usable;
      if (!usable) return;
      setStaged((current) =>
        current?.battleId === battleId && current.cardInstanceId === instanceId
          ? null
          : { battleId, cardInstanceId: instanceId, targetInstanceId: null }
      );
    },
    [active, battleId, me, cardDb, stageCounterGranted]
  );

  const toggleTarget = useCallback(
    (instanceId: string) => {
      if (!offeredTargets.includes(instanceId)) return;
      setStaged((current) =>
        current
          ? {
              ...current,
              targetInstanceId:
                current.targetInstanceId === instanceId ? null : instanceId,
            }
          : current
      );
    },
    [offeredTargets]
  );

  const reset = useCallback(() => setStaged(null), []);

  const canConfirm = !!card && (!needsTarget || !!targetInstanceId);
  const confirm = useCallback(() => {
    if (!card || !battle || !canConfirm) return;
    const action = counterAction(
      card,
      data,
      needsTarget ? targetInstanceId : null,
      battle.targetInstanceId
    );
    setStaged(null);
    if (action) onCommit(action);
  }, [card, battle, canConfirm, data, needsTarget, targetInstanceId, onCommit]);

  // Escape clears the staged Counter, like every staged pick.
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStaged(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [card]);

  /** Pick states for the targets on the board while a card is staged. */
  const targetSelectionById = useMemo(() => {
    if (offeredTargets.length === 0) return null;
    const byId = new Map<string, TargetCardSelectionState>();
    for (const id of offeredTargets) {
      byId.set(id, {
        selected: id === targetInstanceId,
        eligible: id !== targetInstanceId,
        disabledReason: null,
        offered: true,
      });
    }
    return byId;
  }, [offeredTargets, targetInstanceId]);

  return {
    selectedCardId: card?.instanceId ?? null,
    targetInstanceId,
    /** A card is staged and wants a target picked on the board. */
    pickingTarget: offeredTargets.length > 0,
    canConfirm,
    hasStaged: !!card,
    toggleCard,
    toggleTarget,
    confirm,
    reset,
    targetSelectionById,
  };
}
