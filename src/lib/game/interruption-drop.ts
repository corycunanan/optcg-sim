import type {
  CardDb,
  GameAction,
  PlayerState,
  TurnState,
} from "@shared/game-types";
import { counterEventTargetsOwnCard } from "./counter-step";

/**
 * A drop the player made that the board holds until they answer the
 * interruption dialog (docs/design/PROMPT-SPEC.md §2 "Interruption dialog").
 * The dropped card hovers over `targetInstanceId`; Confirm sends `action`,
 * Back returns the card to the hand and sends nothing.
 */
export interface PendingDrop {
  action: GameAction;
  /** The hand card that was dropped. */
  cardInstanceId: string;
  /** The board card it hovers over. */
  targetInstanceId: string;
  eyebrow: string;
  question: string;
}

/** Characters fill five slots (rule 3-7-6-1). */
export const CHARACTER_AREA_SIZE = 5;

function cardName(cardDb: CardDb, cardId: string): string {
  return cardDb[cardId]?.name ?? cardId;
}

/**
 * Decides whether a drop needs the interruption dialog before it is sent.
 * Returns null when the action should go straight to the server.
 *
 * - Full Character area (§6.7): a Character dropped onto one of your five
 *   Characters asks "Trash [Name] to play [Name]?" about that one card.
 * - Another target (§7.3): a Counter given to one of your cards that is not
 *   being attacked asks "Give +N to [Name]? [Name] is not being attacked."
 *   Legal (rule 7-1-3-1-1) but usually a mistake.
 */
export function interruptDrop(
  action: GameAction,
  me: PlayerState | null,
  cardDb: CardDb,
  battle: TurnState["battle"] | null = null
): PendingDrop | null {
  if (!me) return null;

  if (
    (action.type === "USE_COUNTER" || action.type === "USE_COUNTER_EVENT") &&
    battle &&
    action.counterTargetInstanceId !== battle.targetInstanceId
  ) {
    const played = me.hand.find(
      (card) => card.instanceId === action.cardInstanceId
    );
    const target = [me.leader, ...me.characters].find(
      (card) => card?.instanceId === action.counterTargetInstanceId
    );
    if (!played || !target) return null;
    const data = cardDb[played.cardId];
    // An Event with no target on your side names the attacked card anyway.
    if (action.type === "USE_COUNTER_EVENT" && !counterEventTargetsOwnCard(data)) {
      return null;
    }
    const targetName = cardName(cardDb, target.cardId);
    const amount =
      action.type === "USE_COUNTER"
        ? (played.effectiveCounter ?? data?.counter ?? null)
        : counterEventPower(data?.effectText ?? "");
    const ask = amount
      ? `Give +${amount} to ${targetName}?`
      : `Use ${cardName(cardDb, played.cardId)} on ${targetName}?`;
    return {
      action,
      cardInstanceId: played.instanceId,
      targetInstanceId: target.instanceId,
      eyebrow: "Battle · Counter Step",
      question: `${ask} ${targetName} is not being attacked.`,
    };
  }

  if (action.type === "PLAY_CARD" && action.position != null) {
    const played = me.hand.find(
      (card) => card.instanceId === action.cardInstanceId
    );
    if (!played || cardDb[played.cardId]?.type !== "Character") return null;
    const filled = me.characters.filter(Boolean).length;
    if (filled < CHARACTER_AREA_SIZE) return null;
    const replaced = me.characters[action.position];
    if (!replaced) return null;
    return {
      action,
      cardInstanceId: played.instanceId,
      targetInstanceId: replaced.instanceId,
      eyebrow: "Game rule · Character area full",
      question: `Trash ${cardName(cardDb, replaced.cardId)} to play ${cardName(cardDb, played.cardId)}?`,
    };
  }

  return null;
}

/** "+4000" from a Counter Event's "[Counter] … gains +4000 power" text. */
function counterEventPower(text: string): number | null {
  const clause = text.slice(Math.max(0, text.indexOf("[Counter]")));
  const match = /\+(\d+) power/.exec(clause);
  return match ? Number(match[1]) : null;
}
