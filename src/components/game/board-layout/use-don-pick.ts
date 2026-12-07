"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  GameAction,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import {
  buildDonPickModel,
  donPickKey,
  donPickSpec,
} from "@/lib/game/don-pick";

const EMPTY: ReadonlySet<string> = new Set();

/**
 * Staged on-board DON!! pick for a DON!! PLAYER_CHOICE prompt (Prompt Spec
 * §8): click a DON!! in the cost area or under a card to stage it, Confirm
 * sends the matching choice, Reset (or Escape) clears. Nothing moves or is
 * sent before Confirm.
 */
export function useDonPick({
  prompt,
  me,
  onAction,
}: {
  prompt: PromptOptions | null;
  me: PlayerState | null;
  onAction: (action: GameAction) => void;
}) {
  const spec = useMemo(() => donPickSpec(prompt, me), [prompt, me]);
  const key =
    spec && prompt?.promptType === "PLAYER_CHOICE" ? donPickKey(prompt, spec) : null;
  const [state, setState] = useState<{ key: string | null; selected: ReadonlySet<string> }>({
    key: null,
    selected: EMPTY,
  });
  const selected = state.key === key ? state.selected : EMPTY;
  const model = useMemo(
    () => (spec ? buildDonPickModel(spec, selected) : null),
    [spec, selected],
  );

  const toggle = useCallback(
    (donInstanceId: string) => {
      if (!key || !model) return;
      const entry = model.byId.get(donInstanceId);
      if (!entry || entry.disabledReason) return;
      const next = new Set(selected);
      if (next.has(donInstanceId)) next.delete(donInstanceId);
      else next.add(donInstanceId);
      setState({ key, selected: next });
    },
    [key, model, selected],
  );

  const clear = useCallback(() => {
    if (key) setState({ key, selected: EMPTY });
  }, [key]);

  useEffect(() => {
    if (!key) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") clear();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [clear, key]);

  const confirm = useCallback(() => {
    if (!model?.choiceId) return;
    onAction({ type: "PLAYER_CHOICE", choiceId: model.choiceId });
  }, [model, onAction]);

  const skip = useCallback(() => {
    if (!spec?.skippable) return;
    onAction({ type: "PLAYER_CHOICE", choiceId: "skip" });
  }, [onAction, spec]);

  return { spec, model, toggle, clear, confirm, skip };
}

export type DonPick = ReturnType<typeof useDonPick>;
