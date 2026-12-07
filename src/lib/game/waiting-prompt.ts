import type {
  EffectOriginLabel,
  WaitingPromptView,
} from "@shared/game-types";
import type { EffectModalOrigin } from "./effect-modal";

/**
 * What the waiting player may see of the prompt the opponent is answering
 * (docs/design/PROMPT-SPEC.md §10). The worker builds `WaitingPromptView`
 * and sends it only to the waiting player (OPT-1076); the client renders it
 * as sent and never derives it from its own state.
 */
export type {
  WaitingPromptSource,
  WaitingPromptView,
} from "@shared/game-types";

export interface WaitingModalView {
  source: { cardId: string } | null;
  origin: EffectModalOrigin;
  headline: string;
  effectText?: string;
}

export const WAITING_CHOOSING = "Opponent is choosing";
export const WAITING_DECIDING = "Opponent is deciding";

/**
 * The copy and source card for the waiting modal (§10):
 * - an effect of a card on the field or a played Event: "Opponent is
 *   choosing", the source card and its text, "Opponent's … effect" in red;
 * - an effect of the viewer's own card that makes the opponent choose: the
 *   same, with the viewer's own origin label;
 * - a Life Trigger: a plain "Opponent is deciding", with no card and no
 *   "Trigger" label (rule 10-1-5-2);
 * - anything else (battle choices, picks from hidden zones): the headline
 *   only.
 */
export function waitingModalView({
  view,
  myIndex,
}: {
  view: WaitingPromptView;
  myIndex: 0 | 1 | null;
}): WaitingModalView {
  if (view.kind === "LIFE_TRIGGER") {
    return {
      source: null,
      origin: { label: "Battle", opponent: true, cost: false },
      headline: WAITING_DECIDING,
    };
  }
  if (view.kind === "BATTLE") {
    return {
      source: null,
      origin: { label: "Battle", opponent: true, cost: false },
      headline: WAITING_CHOOSING,
    };
  }

  const source = view.kind === "EFFECT" ? view.source : undefined;
  if (!source) {
    return {
      source: null,
      origin: { label: "Opponent's effect", opponent: true, cost: false },
      headline: WAITING_CHOOSING,
    };
  }

  // The card's controller decides whose label it gets: the viewer's own
  // card keeps the plain label, the opponent's reads "Opponent's …".
  const opponentSource = source.controller !== myIndex;
  const base = originBase(source.originLabel);
  return {
    source: { cardId: source.cardId },
    origin: opponentSource
      ? {
          label: `Opponent's ${base === "Card effect" ? "card effect" : base}`,
          opponent: true,
          cost: false,
        }
      : { label: base, opponent: false, cost: false },
    headline: WAITING_CHOOSING,
    effectText: view.effectText || undefined,
  };
}

function originBase(label: EffectOriginLabel): string {
  return label === "Effect" ? "Card effect" : label;
}

/** Stable key for one waiting view: "Look at board" resets and the modal
 * re-announces when it changes. The worker's prompt id separates two prompts
 * in a row from the same source. */
export function waitingPromptKey(view: WaitingPromptView): string {
  return [
    view.respondingPlayer,
    view.kind,
    view.source?.instanceId ?? view.source?.cardId ?? "",
    view.promptId ?? "",
  ].join(":");
}
