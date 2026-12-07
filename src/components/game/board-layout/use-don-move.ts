"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { GameAction, PlayerState, PromptOptions } from "@shared/game-types";
import {
  INITIAL_DON_MOVE,
  buildDonMoveModel,
  donMoveAction,
  donMoveDragAllowed,
  donMoveDropAction,
  donMoveDropTargets,
  donMoveKey,
  toggleDonMove,
  type DonMoveState,
} from "@/lib/game/don-move";

/**
 * The two-step "move given DON!!" prompt (Prompt Spec §8, OPT-1106): stage
 * given DON!!, Confirm, then pick the Character, Confirm. Back returns to
 * step 1 with the staged DON!! kept; Reset (or Escape) clears the current
 * step. Nothing moves before the final Confirm.
 */
export function useDonMove({
  prompt: options,
  me,
  onAction,
}: {
  prompt: PromptOptions | null;
  me: PlayerState | null;
  onAction: (action: GameAction) => void;
}) {
  const prompt = options?.promptType === "REDISTRIBUTE_DON" ? options : null;
  const key = prompt ? donMoveKey(prompt) : null;
  const [stored, setStored] = useState<{ key: string | null; state: DonMoveState }>({
    key: null,
    state: INITIAL_DON_MOVE,
  });
  const state = stored.key === key ? stored.state : INITIAL_DON_MOVE;
  const model = useMemo(
    () => (prompt ? buildDonMoveModel(prompt, me, state) : null),
    [prompt, me, state],
  );
  const set = useCallback(
    (next: DonMoveState) => {
      if (key) setStored({ key, state: next });
    },
    [key],
  );

  const toggle = useCallback(
    (id: string) => {
      if (prompt) set(toggleDonMove(prompt, me, state, id));
    },
    [me, prompt, set, state],
  );

  const clear = useCallback(() => {
    set(
      state.step === "pick-don"
        ? INITIAL_DON_MOVE
        : { ...state, targetId: null },
    );
  }, [set, state]);

  useEffect(() => {
    if (!key) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") clear();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [clear, key]);

  const confirm = useCallback(() => {
    if (!prompt || !model?.canConfirm) return;
    if (state.step === "pick-don") {
      set({ ...state, step: "pick-character" });
      return;
    }
    const action = donMoveAction(prompt, me, state);
    if (action) onAction(action);
  }, [me, model, onAction, prompt, set, state]);

  const back = useCallback(() => {
    set({ ...state, step: "pick-don", targetId: null });
  }, [set, state]);

  const skip = useCallback(() => {
    if (prompt) onAction({ type: "REDISTRIBUTE_DON", transfers: [] });
  }, [onAction, prompt]);

  // One DON!! dragged onto one recipient answers a move of up to 1 on drop
  // (OPT-1107).
  const dragAllowed = donMoveDragAllowed(prompt, state);
  const dropTargetsFor = useCallback(
    (donId: string) =>
      prompt && dragAllowed ? donMoveDropTargets(prompt, me, donId) : new Set<string>(),
    [dragAllowed, me, prompt],
  );
  const drop = useCallback(
    (donId: string, toCardId: string) => {
      if (!prompt || !dragAllowed) return;
      const action = donMoveDropAction(prompt, me, donId, toCardId);
      if (action) onAction(action);
    },
    [dragAllowed, me, onAction, prompt],
  );

  return {
    prompt,
    state,
    model,
    toggle,
    clear,
    confirm,
    back,
    skip,
    dragAllowed,
    dropTargetsFor,
    drop,
  };
}

export type DonMove = ReturnType<typeof useDonMove>;
