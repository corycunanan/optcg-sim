"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CardDb,
  GameAction,
  PromptOptions,
} from "@shared/game-types";
import { effectModalSource } from "@/lib/game/effect-modal";
import {
  buildEffectRow,
  DECLINE_ALL_CHOICE_ID,
  triggerOrderOf,
  type EffectRow,
  type EffectRowEffect,
} from "@/lib/game/trigger-order";

export interface EffectRowChoice {
  row: EffectRow;
  /** The effect with a cost staged for Confirm. */
  selectedChoiceId: string | null;
  /** The tile whose tooltip is pinned open (a card that fired 2+ effects). */
  pinnedKey: string | null;
  /** A click on an effect: no cost activates, a cost stages it. */
  chooseEffect: (effect: EffectRowEffect) => void;
  pin: (key: string | null) => void;
  confirm: () => void;
  skip: () => void;
  clear: () => void;
  /** The row is shown from the last prompt while the picked effect resolves
   * (no answerable prompt of its own right now). */
  held: boolean;
}

interface Consent {
  /** The row prompt the pick answered. */
  fromKey: string | null;
  choiceId: string;
  cardId: string;
  instanceId?: string;
}

/**
 * "Activate an effect?" state (Prompt Spec §6.5): the row of tiles, the staged
 * effect with a cost, the pinned tooltip, and the hand-off while a picked
 * effect resolves.
 *
 * The worker still asks "Activate this effect?" after an optional effect with
 * no cost is picked from the row (OPT-1080 only folds that ask into a cost
 * pick, which the player still answers). The row pick is the player's consent, so that follow-up is answered here, once,
 * when it names the same card, and its modal is never shown (`suppressPrompt`).
 * While the picked effect resolves, the last row stays up without the picked
 * effect so the other tiles do not fly home and back.
 */
export function useEffectRow({
  prompt,
  promptKey,
  blocked,
  cardDb,
  onAction,
}: {
  /** The prompt as the board would show it (null while blocked). */
  prompt: PromptOptions | null;
  promptKey: string | null;
  /** Prompts are held back while effects play. */
  blocked: boolean;
  cardDb: CardDb;
  onAction: (action: GameAction) => void;
}): { choice: EffectRowChoice | null; suppressPrompt: boolean } {
  const view = triggerOrderOf(prompt);
  const liveRow = useMemo(
    () =>
      view && prompt?.promptType === "PLAYER_CHOICE"
        ? buildEffectRow(prompt, view, cardDb)
        : null,
    [view, prompt, cardDb]
  );

  const [staged, setStaged] = useState<{
    key: string | null;
    choiceId: string | null;
    pinned: string | null;
  }>({ key: null, choiceId: null, pinned: null });
  const [consent, setConsent] = useState<Consent | null>(null);
  const [heldRow, setHeldRow] = useState<EffectRow | null>(null);
  const answeredRef = useRef<string | null>(null);

  // A follow-up "Activate this effect?" for the card just picked from the row.
  const followUp =
    !!consent &&
    prompt?.promptType === "OPTIONAL_EFFECT" &&
    promptKey !== consent.fromKey &&
    (() => {
      const source = effectModalSource(prompt);
      if (!source) return false;
      if (consent.instanceId && source.instanceId) {
        return source.instanceId === consent.instanceId;
      }
      return source.cardId === consent.cardId;
    })();

  useEffect(() => {
    if (!followUp || answeredRef.current === promptKey) return;
    answeredRef.current = promptKey;
    onAction({ type: "PLAYER_CHOICE", choiceId: "activate" });
  }, [followUp, promptKey, onAction]);

  // The hand-off ends at the next prompt that is not the follow-up: the row
  // again (live), another prompt (its own pick takes the board), or nothing
  // once effects have finished playing. Adjusted during render, so the held
  // row never outlives the hand-off by a frame.
  if (
    consent &&
    !followUp &&
    !(prompt && promptKey === consent.fromKey) &&
    !(!prompt && blocked)
  ) {
    setConsent(null);
    setHeldRow(null);
  }

  const send = useCallback(
    (effect: EffectRowEffect, row: EffectRow) => {
      const tile = row.tiles.find((candidate) =>
        candidate.pending.some((p) => p.choiceId === effect.choiceId)
      );
      if (tile) {
        setConsent({
          fromKey: promptKey,
          choiceId: effect.choiceId,
          cardId: tile.cardId,
          instanceId: tile.instanceId,
        });
        setHeldRow(withoutEffect(row, effect.choiceId));
      }
      setStaged({ key: null, choiceId: null, pinned: null });
      onAction({ type: "PLAYER_CHOICE", choiceId: effect.choiceId });
    },
    [onAction, promptKey]
  );

  const row = liveRow ?? (consent ? heldRow : null);
  const live = !!liveRow;
  const current = staged.key === promptKey ? staged : null;
  const selectedChoiceId =
    live &&
    current?.choiceId &&
    liveRow.tiles.some((tile) =>
      tile.pending.some((effect) => effect.choiceId === current.choiceId)
    )
      ? current.choiceId
      : null;

  const chooseEffect = useCallback(
    (effect: EffectRowEffect) => {
      if (!liveRow) return;
      if (effect.hasCost) {
        // An effect with a cost is staged, then confirmed (§3).
        setStaged((prev) => ({
          key: promptKey,
          choiceId: effect.choiceId,
          pinned: prev.key === promptKey ? prev.pinned : null,
        }));
        return;
      }
      send(effect, liveRow);
    },
    [liveRow, promptKey, send]
  );

  const pin = useCallback(
    (key: string | null) =>
      setStaged((prev) => ({
        key: promptKey,
        choiceId: prev.key === promptKey ? prev.choiceId : null,
        pinned: key,
      })),
    [promptKey]
  );

  const confirm = useCallback(() => {
    if (!liveRow || !selectedChoiceId) return;
    const effect = liveRow.tiles
      .flatMap((tile) => tile.pending)
      .find((candidate) => candidate.choiceId === selectedChoiceId);
    if (effect) send(effect, liveRow);
  }, [liveRow, selectedChoiceId, send]);

  const skip = useCallback(() => {
    if (!liveRow?.canSkip) return;
    setStaged({ key: null, choiceId: null, pinned: null });
    onAction({ type: "PLAYER_CHOICE", choiceId: DECLINE_ALL_CHOICE_ID });
  }, [liveRow, onAction]);

  const clear = useCallback(
    () =>
      setStaged((prev) => ({
        key: promptKey,
        choiceId: null,
        pinned: prev.key === promptKey ? prev.pinned : null,
      })),
    [promptKey]
  );

  if (!row || row.tiles.length === 0) {
    return { choice: null, suppressPrompt: followUp };
  }
  return {
    choice: {
      row,
      selectedChoiceId,
      pinnedKey: live ? (current?.pinned ?? null) : null,
      chooseEffect,
      pin,
      confirm,
      skip,
      clear,
      held: !live,
    },
    suppressPrompt: followUp,
  };
}

/** The row with one effect taken out (and its tile, if nothing is left). */
function withoutEffect(row: EffectRow, choiceId: string): EffectRow {
  const tiles = row.tiles
    .map((tile) => {
      const pending = tile.pending.filter(
        (effect) => effect.choiceId !== choiceId
      );
      return {
        ...tile,
        pending,
        required: pending.some((effect) => effect.required),
        lines: tile.lines.map((line) =>
          line.pending?.choiceId === choiceId
            ? { ...line, pending: null, used: true }
            : line
        ),
      };
    })
    .filter((tile) => tile.pending.length > 0);
  const requiredLeft = tiles.reduce(
    (sum, tile) => sum + tile.pending.filter((effect) => effect.required).length,
    0
  );
  return { ...row, tiles, requiredLeft, canSkip: false };
}
