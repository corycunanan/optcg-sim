import type { CardDb, GameAction, PlayerState } from "@shared/game-types";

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
 */
export function interruptDrop(
  action: GameAction,
  me: PlayerState | null,
  cardDb: CardDb
): PendingDrop | null {
  if (!me) return null;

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
