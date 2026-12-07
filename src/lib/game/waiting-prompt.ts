import type { CardDb, PlayerState } from "@shared/game-types";
import { isOpponentCard, type EffectModalOrigin } from "./effect-modal";

/**
 * What the waiting player may see of the prompt the opponent is answering
 * (docs/design/PROMPT-SPEC.md §10). The worker builds this view and sends it
 * only to the waiting player (OPT-1076); the client renders it as sent and
 * never derives it from its own state.
 *
 * Mirrors `WaitingPromptView` in `shared/game-types.ts` (OPT-1076, track 3).
 */
export interface WaitingPromptSource {
  cardId: string;
  instanceId?: string;
  zone: string;
}

export interface WaitingPromptView {
  respondingPlayer: 0 | 1;
  kind: "EFFECT" | "LIFE_TRIGGER" | "BATTLE" | "DECISION";
  /** Only for publicly visible sources (Leader, Character, Stage, trash). */
  source?: WaitingPromptSource;
  /** The source card's printed effect text. */
  effectText?: string;
  /** Face-down cards the picker is looking at, for a hidden-zone pick. */
  faceDownCount?: number;
}

export interface WaitingModalView {
  source: { cardId: string } | null;
  origin: EffectModalOrigin;
  headline: string;
  effectText?: string;
}

const ORIGIN_BY_CARD_TYPE: Record<string, string> = {
  Leader: "Leader effect",
  Character: "Character effect",
  Event: "Event effect",
  Stage: "Stage effect",
};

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
  cardDb,
  myIndex,
  me,
  opp,
}: {
  view: WaitingPromptView;
  cardDb: CardDb;
  myIndex: 0 | 1 | null;
  me: PlayerState | null;
  opp: PlayerState | null;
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

  // The card's controller decides whose label it gets. A source the viewer
  // cannot find on either side is read as the responding player's own.
  const instanceId = source.instanceId;
  const known =
    !!instanceId && [me, opp].some((player) => playerHas(player, instanceId));
  const opponentSource = known
    ? isOpponentCard(source.instanceId, myIndex, me, opp)
    : view.respondingPlayer !== myIndex;
  const base =
    ORIGIN_BY_CARD_TYPE[cardDb[source.cardId]?.type ?? ""] ?? "Card effect";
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

function playerHas(player: PlayerState | null, instanceId: string): boolean {
  if (!player) return false;
  return [
    player.leader,
    ...player.characters,
    player.stage,
    ...player.trash,
  ].some((card) => card?.instanceId === instanceId);
}

/** Stable key for one waiting view: "Look at board" resets when it changes. */
export function waitingPromptKey(view: WaitingPromptView): string {
  return [
    view.respondingPlayer,
    view.kind,
    view.source?.instanceId ?? view.source?.cardId ?? "",
  ].join(":");
}
