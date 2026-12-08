"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ArrangeTopCardsPrompt,
  CardDb,
  CardInstance,
  GameAction,
  PromptOptions,
} from "@shared/game-types";
import {
  arrangeDestinations,
  arrangePickable,
  classifyHiddenZonePick,
  eligibilityLabel,
  hiddenPickCanSkip,
  isSameNameReason,
  hiddenPickHelperLine,
  matchPickLook,
  ORDER_STEP_HELPER,
  moveInOrder,
  togglePick,
  type HiddenZonePick,
} from "@/lib/game/hidden-zone-pick";
import {
  buildTargetSelectionModel,
  selectTargetPromptKey,
  type TargetCardSelectionState,
} from "@/lib/game/target-selection";
import type { PromptButton, PromptButtonWord } from "@/lib/game/prompt-commit";
import { promptButtons } from "@/lib/game/prompt-commit";
import { generatedPickHeadline, pickCountText } from "@/lib/game/effect-modal";
import type { DeckLook } from "@/lib/game/deck-look";

/** How one card of a hidden-zone pick shows in the fan. */
export interface HiddenPickSlot {
  card: CardInstance;
  /** "eligible" can be picked, "ineligible" cannot, "selected" is staged. */
  state: "eligible" | "ineligible" | "selected";
  /** The line under the card: "Eligible", "Not eligible". */
  label: string | null;
  /** Why the card cannot be picked, for its tooltip and screen readers. */
  disabledReason: string | null;
  /** Shows its back: a blind pick (rule 8-4-4-1). */
  faceDown: boolean;
}

export interface HiddenZonePickState {
  pick: HiddenZonePick;
  /** Identifies this prompt's local state. */
  promptKey: string;
  step: "pick" | "order";
  /** Cards in fan order, left to right. In the order step: the rest, in
   *  the order the player set, then the kept cards. */
  slots: HiddenPickSlot[];
  /** Order step: the cards being ordered, left to right. */
  order: string[];
  /** Order step: picks that leave the fan after Confirm. */
  kept: string[];
  selectedCount: number;
  toggle: (instanceId: string) => void;
  /** Order step: put a card at a new place in the row. */
  move: (instanceId: string, toIndex: number) => void;
  clear: () => void;
  /** Buttons of the current step, wired to their actions. */
  buttons: Array<PromptButton & { onSelect: () => void }>;
  /** Modal headline of the current step, when the prompt has none. */
  headline: string | null;
  /** Modal helper line of the current step (Prompt Spec §5). */
  helper: string;
  /** Whose zone the cards come from. */
  owner: "self" | "opponent";
  /** Two-zone pick: pick states of the cards picked in place (hand or
   *  field), sharing this pick's limit (Prompt Spec §6.3). Null otherwise. */
  placeById: ReadonlyMap<string, TargetCardSelectionState> | null;
}

type LocalState = {
  promptKey: string | null;
  picks: string[];
  step: "pick" | "order";
  order: string[];
  kept: string[];
};

const EMPTY: LocalState = {
  promptKey: null,
  picks: [],
  step: "pick",
  order: [],
  kept: [],
};

function arrangePromptKey(prompt: ArrangeTopCardsPrompt): string {
  return JSON.stringify({
    arrange: prompt.cards.map((card) => card.instanceId),
    validTargets: prompt.validTargets ?? null,
    maxKeep: prompt.maxKeep ?? 1,
    effectDescription: prompt.effectDescription,
  });
}

function bind(
  buttons: PromptButton[],
  handlers: Partial<Record<PromptButtonWord, () => void>>
): Array<PromptButton & { onSelect: () => void }> {
  return buttons.map((button) => {
    const onSelect = handlers[button.word];
    return {
      ...button,
      disabled: button.disabled || !onSelect,
      onSelect: onSelect ?? (() => {}),
    };
  });
}

/**
 * Local state of a hidden-zone pick (Prompt Spec §6.2): the staged picks,
 * and for an `ARRANGE_TOP_CARDS` prompt the order step for the rest. The
 * fan draws `slots`; the effect modal shows `buttons`.
 */
export function useHiddenZonePick({
  prompt,
  visibleIds,
  cardDb,
  onAction,
  viewerIndex,
  looks = [],
  enabled = true,
}: {
  prompt: PromptOptions | null;
  /** The viewer's seat, to tell their zones from the opponent's. */
  viewerIndex: 0 | 1 | null;
  /** Recent look-at-top-N events: a pick over one names its N. */
  looks?: readonly DeckLook[];
  /** Cards a pick can offer in place (both fields and the viewer's hand). */
  visibleIds: ReadonlySet<string>;
  cardDb: CardDb;
  onAction: (action: GameAction) => void;
  /** Which layouts this board answers in the center. */
  enabled?: boolean;
}): HiddenZonePickState | null {
  const pick = useMemo(
    () => (enabled ? classifyHiddenZonePick(prompt, visibleIds) : null),
    [enabled, prompt, visibleIds]
  );
  const selectPrompt =
    pick && prompt?.promptType === "SELECT_TARGET" ? prompt : null;
  const arrangePrompt =
    pick && prompt?.promptType === "ARRANGE_TOP_CARDS" ? prompt : null;
  const promptKey = selectPrompt
    ? selectTargetPromptKey(selectPrompt)
    : arrangePrompt
      ? arrangePromptKey(arrangePrompt)
      : null;

  const [local, setLocal] = useState<LocalState>(EMPTY);
  const state: LocalState = useMemo(
    () =>
      local.promptKey === promptKey && promptKey !== null
        ? local
        : {
            ...EMPTY,
            promptKey,
            // A pure reorder (maxKeep 0) has no pick step.
            ...(arrangePrompt && (arrangePrompt.maxKeep ?? 1) === 0
              ? {
                  step: "order" as const,
                  order: arrangePrompt.cards.map((card) => card.instanceId),
                }
              : {}),
          },
    [arrangePrompt, local, promptKey]
  );
  const update = useCallback(
    (next: (current: LocalState) => LocalState) => {
      if (!promptKey) return;
      setLocal((current) =>
        next(current.promptKey === promptKey ? current : state)
      );
    },
    [promptKey, state]
  );

  const selectModel = useMemo(
    () =>
      selectPrompt
        ? buildTargetSelectionModel(selectPrompt, new Set(state.picks), cardDb)
        : null,
    [cardDb, selectPrompt, state.picks]
  );

  // At a full pick, picking another card drops the earliest pick. That swap
  // must still be legal: a card named like one of the picks that stay is
  // blocked, as are other constraint breaks (Codex review on #903). Maps each
  // offered card the limit disables to the reason the swap is refused, or
  // null when the swap is allowed.
  const replaceReasons = useMemo(() => {
    const reasons = new Map<string, string | null>();
    if (!selectPrompt || !selectModel) return reasons;
    for (const [id, cardState] of selectModel.byId) {
      if (!cardState.offered) continue;
      if (cardState.disabledReason !== "Selection limit reached") continue;
      const next = togglePick(state.picks, id, selectPrompt.countMax);
      const kept = new Set(next.filter((picked) => picked !== id));
      const swap = buildTargetSelectionModel(selectPrompt, kept, cardDb);
      reasons.set(id, swap.byId.get(id)?.disabledReason ?? null);
    }
    return reasons;
  }, [cardDb, selectModel, selectPrompt, state.picks]);

  const clear = useCallback(() => {
    update((current) =>
      current.step === "order"
        ? {
            ...current,
            order: arrangePrompt
              ? arrangePrompt.cards
                  .map((card) => card.instanceId)
                  .filter((id) => !current.kept.includes(id))
              : current.order,
          }
        : { ...current, picks: [] }
    );
  }, [arrangePrompt, update]);

  // Escape clears the staged pick, as Reset does (Prompt Spec §4).
  useEffect(() => {
    if (!pick) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) clear();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [clear, pick]);

  const toggle = useCallback(
    (instanceId: string) => {
      if (state.step !== "pick") return;
      if (selectPrompt && selectModel) {
        const cardState = selectModel.byId.get(instanceId);
        if (!cardState?.offered) return;
        const full = cardState.disabledReason === "Selection limit reached";
        if (cardState.disabledReason && !full) return;
        if (full && replaceReasons.get(instanceId)) return;
        update((current) => ({
          ...current,
          picks: togglePick(current.picks, instanceId, selectPrompt.countMax),
        }));
        return;
      }
      if (arrangePrompt) {
        if (!arrangePickable(arrangePrompt).has(instanceId)) return;
        update((current) => ({
          ...current,
          picks: togglePick(
            current.picks,
            instanceId,
            arrangePrompt.maxKeep ?? 1
          ),
        }));
      }
    },
    [arrangePrompt, replaceReasons, selectModel, selectPrompt, state.step, update]
  );

  const move = useCallback(
    (instanceId: string, toIndex: number) => {
      update((current) =>
        current.step === "order"
          ? { ...current, order: moveInOrder(current.order, instanceId, toIndex) }
          : current
      );
    },
    [update]
  );

  if (!pick || !promptKey) return null;
  const owner =
    viewerIndex !== null && pick.cards[0] && pick.cards[0].owner !== viewerIndex
      ? ("opponent" as const)
      : ("self" as const);

  /* ── SELECT_TARGET ─────────────────────────────────────────────── */
  if (selectPrompt && selectModel) {
    const picksInOrder = state.picks.filter((id) =>
      selectModel.byId.get(id)?.selected
    );
    const slots: HiddenPickSlot[] = pick.cards.map((card) => {
      const cardState = selectModel.byId.get(card.instanceId);
      const selected = !!cardState?.selected;
      const offered = !!cardState?.offered;
      // A full pick does not grey out the other offered cards: picking one
      // drops the earliest pick (Prompt Spec §6.3).
      const swapReason = cardState
        ? effectiveReason(cardState.disabledReason, replaceReasons.get(card.instanceId))
        : null;
      const pickable = offered && !swapReason;
      const sameName = isSameNameReason(swapReason);
      return {
        card,
        state: selected ? "selected" : pickable ? "eligible" : "ineligible",
        label: pick.blind
          ? null
          : sameName && offered
            ? "Same name"
            : eligibilityLabel(offered),
        disabledReason: pickable || selected ? null : swapReason,
        faceDown: pick.blind,
      };
    });
    // Cards picked in place read the same states, except that a full pick
    // leaves them pickable: picking one drops the earliest pick (§6.3).
    let placeById: Map<string, TargetCardSelectionState> | null = null;
    if (pick.placeIds.size > 0) {
      placeById = new Map();
      for (const id of pick.placeIds) {
        const cardState = selectModel.byId.get(id);
        if (!cardState) continue;
        const full = cardState.disabledReason === "Selection limit reached";
        const swapReason = replaceReasons.get(id) ?? null;
        placeById.set(
          id,
          !full
            ? cardState
            : swapReason
              ? { ...cardState, disabledReason: swapReason }
              : { ...cardState, eligible: true, disabledReason: null }
        );
      }
    }
    const confirm = () => {
      if (!selectModel.canConfirm) return;
      onAction({ type: "SELECT_TARGET", selectedInstanceIds: picksInOrder });
    };
    const skip = hiddenPickCanSkip(selectPrompt)
      ? () => onAction({ type: "SELECT_TARGET", selectedInstanceIds: [] })
      : undefined;
    return {
      pick,
      promptKey,
      owner,
      step: "pick",
      slots,
      order: [],
      kept: [],
      selectedCount: picksInOrder.length,
      toggle,
      move,
      clear,
      placeById,
      headline: null,
      helper: hiddenPickHelperLine({
        zones: pick.zones,
        placeZones: pick.placeZones,
        countMin: selectPrompt.countMin,
        countMax: selectPrompt.countMax,
        lookCount: matchPickLook(looks, selectPrompt.cards)?.look.cardIds.length,
        owner,
      }),
      buttons: bind(
        promptButtons({
          kind: "pick",
          countMin: hiddenPickCanSkip(selectPrompt) ? 0 : selectPrompt.countMin,
          countMax: selectPrompt.countMax,
          selectedCount: picksInOrder.length,
          selectionLegal: selectModel.canConfirm,
        }),
        { Confirm: confirm, Skip: skip }
      ),
    };
  }

  /* ── ARRANGE_TOP_CARDS ─────────────────────────────────────────── */
  const arrange = arrangePrompt as ArrangeTopCardsPrompt;
  const pickable = arrangePickable(arrange);
  const maxKeep = arrange.maxKeep ?? 1;
  const destinations = arrangeDestinations(arrange);
  const restOrderMatters = arrange.restOrderMatters ?? true;
  const allIds = arrange.cards.map((card) => card.instanceId);
  const byId = new Map(arrange.cards.map((card) => [card.instanceId, card]));
  // "Up to N" keeps may keep nothing; an exact single keep may not.
  const canKeepNone = arrange.validTargets !== undefined || maxKeep > 1;

  const submit = (
    kept: string[],
    rest: string[],
    destination: "top" | "bottom"
  ) => {
    onAction({
      type: "ARRANGE_TOP_CARDS",
      keptCardInstanceId: kept[0] ?? "",
      keptCardInstanceIds: kept,
      orderedInstanceIds: rest,
      destination,
    });
  };

  const advance = (kept: string[]) => {
    const rest = allIds.filter((id) => !kept.includes(id));
    // Nothing left to decide: the order is discarded, or at most one card
    // goes to a single fixed end.
    if (!restOrderMatters || (rest.length <= 1 && destinations.length === 1)) {
      submit(kept, rest, destinations[0]);
      return;
    }
    update((current) => ({
      ...current,
      step: "order",
      kept,
      order: rest,
    }));
  };

  const keepText = pickCountText(canKeepNone ? 0 : 1, maxKeep);
  const keepCount =
    keepText === "1" ? "a card" : `${keepText} ${maxKeep === 1 ? "card" : "cards"}`;

  if (state.step === "pick") {
    const picks = state.picks.filter((id) => pickable.has(id));
    const slots: HiddenPickSlot[] = arrange.cards.map((card) => {
      const selected = picks.includes(card.instanceId);
      const ok = pickable.has(card.instanceId);
      return {
        card,
        state: selected ? "selected" : ok ? "eligible" : "ineligible",
        // Every card eligible: the labels would say nothing.
        label: arrange.validTargets ? eligibilityLabel(ok) : null,
        disabledReason: ok ? null : "This card cannot be chosen for this effect.",
        faceDown: false,
      };
    });
    return {
      pick,
      promptKey,
      owner,
      step: "pick",
      slots,
      order: [],
      kept: [],
      selectedCount: picks.length,
      toggle,
      move,
      clear,
      placeById: null,
      headline: generatedPickHeadline(arrange) ?? `Choose ${keepCount} to keep`,
      helper: hiddenPickHelperLine({
        zones: pick.zones,
        countMin: canKeepNone ? 0 : 1,
        countMax: maxKeep,
        lookCount: matchPickLook(looks, arrange.cards)?.look.cardIds.length,
        owner,
      }),
      buttons: bind(
        promptButtons({
          kind: "pick",
          countMin: canKeepNone ? 0 : 1,
          countMax: maxKeep,
          selectedCount: picks.length,
          selectionLegal: picks.length >= 1 && picks.length <= maxKeep,
        }),
        {
          Confirm: () => {
            if (picks.length === 0) return;
            advance(allIds.filter((id) => picks.includes(id)));
          },
          Skip: canKeepNone ? () => advance([]) : undefined,
        }
      ),
    };
  }

  // Order step: the rest in the player's order, the kept cards after them.
  const slots: HiddenPickSlot[] = [
    ...state.order,
    ...state.kept,
  ].flatMap((id) => {
    const card = byId.get(id);
    if (!card) return [];
    const kept = state.kept.includes(id);
    return [
      {
        card,
        state: kept ? ("selected" as const) : ("eligible" as const),
        label: null,
        disabledReason: null,
        faceDown: false,
      },
    ];
  });
  const back =
    maxKeep > 0
      ? () =>
          update((current) => ({
            ...current,
            step: "pick",
            picks: current.kept,
            kept: [],
            order: [],
          }))
      : undefined;
  const orderButtons: Array<PromptButton & { onSelect: () => void }> = [];
  if (back) {
    orderButtons.push({ word: "Back", primary: false, disabled: false, onSelect: back });
  }
  if (destinations.length > 1) {
    // Top or Bottom commits on a click (Prompt Spec §3, §6.6).
    destinations.forEach((destination, index) => {
      orderButtons.push({
        word: destination === "top" ? "Top" : "Bottom",
        primary: index === destinations.length - 1,
        disabled: false,
        onSelect: () => submit(state.kept, state.order, destination),
      });
    });
  } else {
    orderButtons.push({
      word: "Confirm",
      primary: true,
      disabled: false,
      onSelect: () => submit(state.kept, state.order, destinations[0]),
    });
  }
  return {
    pick,
    promptKey,
    owner,
    step: "order",
    slots,
    order: state.order,
    kept: state.kept,
    selectedCount: state.kept.length,
    toggle,
    move,
    clear,
    placeById: null,
    headline:
      destinations.length > 1
        ? `Place the rest at the top or bottom of your deck`
        : `Place the rest at the ${destinations[0]} of your deck`,
    helper: ORDER_STEP_HELPER,
    buttons: orderButtons,
  };
}

/**
 * The reason a card cannot be picked now. A full pick's "Selection limit
 * reached" gives way to the swap check: null when picking the card (and
 * dropping the earliest pick) stays legal, else the reason it would not.
 */
function effectiveReason(
  reason: string | null | undefined,
  swapReason: string | null | undefined
): string | null {
  if (reason === "Selection limit reached") return swapReason ?? null;
  return reason ?? null;
}
