"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  CardDb,
  GameAction,
  PlayerState,
  SelectTargetPrompt,
} from "@shared/game-types";
import {
  buildTargetSelectionModel,
  collectVisiblePickCards,
  collectBattlefieldDon,
  isBattlefieldTargetPrompt,
  selectTargetPromptKey,
} from "@/lib/game/target-selection";

const EMPTY_SELECTION: ReadonlySet<string> = new Set();

/** Where Escape belongs to text entry, not to the pick. */
const TEXT_ENTRY = "input, textarea, select, [contenteditable='true']";
/** Open layers that Escape closes first: Radix tooltips, popovers, menus. */
const OPEN_LAYER = "[data-radix-popper-content-wrapper], [role='menu']";

/** Whether an Escape keypress should clear the staged pick (OPT-1115). */
export function escapeClearsPick(
  event: Pick<KeyboardEvent, "key" | "defaultPrevented" | "target">,
  doc: Pick<Document, "querySelector"> | null = typeof document === "undefined"
    ? null
    : document
): boolean {
  if (event.key !== "Escape" || event.defaultPrevented) return false;
  const target = event.target as Element | null;
  if (target && typeof target.closest === "function" && target.closest(TEXT_ENTRY)) {
    return false;
  }
  // A layer open at keydown is the one this Escape closes.
  if (doc?.querySelector(OPEN_LAYER)) return false;
  return true;
}

export function useInPlaceTargetSelection({
  prompt,
  me,
  opp,
  cardDb,
  onAction,
  promptHidden = false,
}: {
  prompt: SelectTargetPrompt | null;
  me: PlayerState | null;
  opp: PlayerState | null;
  cardDb: CardDb;
  onAction: (action: GameAction) => void;
  /** "Look at board" is on: Escape leaves the staged pick alone. */
  promptHidden?: boolean;
}) {
  // OPT-1044: the viewer's hand is a visible zone, so hand picks happen in
  // the hand rather than in a dialog. `me` is always the viewer here.
  const battlefieldCards = useMemo(
    () => collectVisiblePickCards(me, opp),
    [me, opp]
  );
  // OPT-792: mixed pools also offer cost-area DON!! by id.
  const battlefieldDon = useMemo(
    () => collectBattlefieldDon(me, opp),
    [me, opp]
  );
  const inPlacePrompt =
    prompt && isBattlefieldTargetPrompt(prompt, battlefieldCards, battlefieldDon)
      ? prompt
      : null;
  const promptKey = inPlacePrompt ? selectTargetPromptKey(inPlacePrompt) : null;
  const [selectionState, setSelectionState] = useState<{
    promptKey: string | null;
    selectedIds: ReadonlySet<string>;
  }>({ promptKey: null, selectedIds: EMPTY_SELECTION });
  const selectedIds =
    selectionState.promptKey === promptKey
      ? selectionState.selectedIds
      : EMPTY_SELECTION;

  const model = useMemo(
    () =>
      inPlacePrompt
        ? buildTargetSelectionModel(
            inPlacePrompt,
            selectedIds,
            cardDb,
            battlefieldCards,
            battlefieldDon
          )
        : null,
    [battlefieldCards, battlefieldDon, cardDb, inPlacePrompt, selectedIds]
  );

  const clear = useCallback(() => {
    if (!promptKey) return;
    setSelectionState({ promptKey, selectedIds: EMPTY_SELECTION });
  }, [promptKey]);

  // Escape clears the staged pick, as Reset does. A click elsewhere no
  // longer clears it: Reset is the one explicit control (Prompt Spec §4).
  // Only while the prompt shows, and only when Escape is not already
  // closing something else (a tooltip, a menu) or editing text (OPT-1115).
  useEffect(() => {
    if (!inPlacePrompt || promptHidden) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (escapeClearsPick(event)) clear();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [clear, inPlacePrompt, promptHidden]);

  const toggle = useCallback(
    (instanceId: string) => {
      if (!promptKey || !model) return;
      const cardState = model.byId.get(instanceId);
      if (!cardState || cardState.disabledReason) return;

      const next = new Set(selectedIds);
      if (next.has(instanceId)) next.delete(instanceId);
      else next.add(instanceId);
      setSelectionState({ promptKey, selectedIds: next });
    },
    [model, promptKey, selectedIds]
  );

  const confirm = useCallback(() => {
    if (!model?.canConfirm) return;
    onAction({
      type: "SELECT_TARGET",
      selectedInstanceIds: model.selectedIds,
    });
  }, [model, onAction]);

  const skip = useCallback(() => {
    // OPT-1080: a pick that opened an optional effect declines it on Skip.
    if (inPlacePrompt?.skipDeclinesEffect) {
      onAction({ type: "PASS" });
      return;
    }
    if (inPlacePrompt?.countMin !== 0) return;
    onAction({ type: "SELECT_TARGET", selectedInstanceIds: [] });
  }, [inPlacePrompt, onAction]);

  return {
    prompt: inPlacePrompt,
    model,
    toggle,
    confirm,
    skip,
    clear,
  };
}
