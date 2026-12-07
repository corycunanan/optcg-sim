"use client";

import { useCallback, useMemo, useState } from "react";
import type { GameAction, PromptOptions } from "@shared/game-types";
import { choiceOptions, type ChoiceOption } from "@/lib/game/choice-options";
import { classifyPlayerChoice } from "@/lib/game/player-choice";

export interface OptionChoice {
  /** "click" commits on the card; "select" stages it for Confirm. */
  mode: "click" | "select";
  options: ChoiceOption[];
  selectedId: string | null;
  pick: (id: string) => void;
  confirm: () => void;
  clear: () => void;
}

/**
 * State of a "Choose one" prompt's option cards (Prompt Spec §6.6), shared
 * by the cards in the board center and the modal's Confirm and Reset. A
 * choice between effects commits on click; a choice between costs is
 * selected, then confirmed. The staged pick is keyed by prompt so the next
 * prompt never inherits it.
 */
export function useOptionChoice(
  prompt: PromptOptions | null,
  promptKey: string | null,
  onAction: (action: GameAction) => void
): OptionChoice | null {
  const [staged, setStaged] = useState<{ key: string | null; id: string } | null>(
    null
  );
  const kind =
    prompt?.promptType === "PLAYER_CHOICE"
      ? classifyPlayerChoice(prompt)
      : null;
  const options = useMemo(
    () =>
      prompt?.promptType === "PLAYER_CHOICE" &&
      (kind === "choose-effect" || kind === "choose-cost")
        ? choiceOptions(prompt, kind)
        : null,
    [prompt, kind]
  );
  const mode = kind === "choose-cost" ? "select" : "click";
  const selectedId =
    staged && staged.key === promptKey && options?.some((o) => o.id === staged.id)
      ? staged.id
      : null;

  const send = useCallback(
    (id: string) => onAction({ type: "PLAYER_CHOICE", choiceId: id }),
    [onAction]
  );
  const pick = useCallback(
    (id: string) => {
      if (mode === "click") send(id);
      else setStaged({ key: promptKey, id });
    },
    [mode, promptKey, send]
  );
  const confirm = useCallback(() => {
    if (selectedId !== null) send(selectedId);
  }, [selectedId, send]);
  const clear = useCallback(() => setStaged(null), []);

  if (!options) return null;
  return { mode, options, selectedId, pick, confirm, clear };
}
