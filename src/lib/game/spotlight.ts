import type { GameEvent } from "@shared/game-types";

export type SpotlightKind = "EVENT" | "REVEAL" | "TRIGGER";

export interface SpotlightCard {
  cardId: string;
  instanceId?: string;
}

export interface SpotlightPresentation {
  id: string;
  kind: SpotlightKind;
  playerIndex: 0 | 1;
  cards: SpotlightCard[];
  source?: string;
  timestamp: number;
}

/** Stable zone-registry key for a card staged in the public spotlight. The
 *  transition layer uses the same key to start travel/transform exits from
 *  the card's actual center-board footprint. */
export function spotlightCardZoneKey(
  presentationId: string,
  card: SpotlightCard
): string {
  return `spotlight-${presentationId}-${card.instanceId ?? card.cardId}`;
}

/** Keep board actions inert while a spotlight is visible or another player answers. */
export function shouldBlockBoardForSpotlight(
  hasActiveSpotlight: boolean,
  promptRespondingPlayer: 0 | 1 | null,
  myIndex: 0 | 1 | null
): boolean {
  const waitingForOtherPlayer =
    promptRespondingPlayer !== null && promptRespondingPlayer !== myIndex;
  return hasActiveSpotlight || waitingForOtherPlayer;
}

function isPublicCardId(cardId: string | undefined): cardId is string {
  return Boolean(cardId && cardId !== "hidden");
}

/** Convert a public game event into the card presentation shown at board center. */
export function eventToSpotlight(
  event: GameEvent
): SpotlightPresentation | null {
  const base: Pick<SpotlightPresentation, "id" | "playerIndex" | "timestamp"> =
    {
      id: `${event.type}-${event.playerIndex}-${event.timestamp}`,
      playerIndex: event.playerIndex,
      timestamp: event.timestamp,
    };

  switch (event.type) {
    case "CARDS_REVEALED": {
      if (event.payload.visibility !== "BOTH") return null;
      // OPT-1056: a searched pick shows its face in the look fan instead.
      if (event.payload.source === "search") return null;
      const cards = event.payload.cards
        .filter((card) => isPublicCardId(card.cardId))
        .map((card) => ({
          cardId: card.cardId,
          instanceId: card.instanceId,
        }));
      if (cards.length === 0) return null;
      return {
        ...base,
        kind: "REVEAL",
        cards,
        source: event.payload.source,
      };
    }
    case "EVENT_ACTIVATED_FROM_HAND":
    case "EVENT_MAIN_RESOLVED_FROM_TRASH": {
      if (!isPublicCardId(event.payload.cardId)) return null;
      return {
        ...base,
        kind: "EVENT",
        cards: [
          {
            cardId: event.payload.cardId,
            instanceId: event.payload.cardInstanceId,
          },
        ],
        source: event.type === "EVENT_ACTIVATED_FROM_HAND" ? "hand" : "trash",
      };
    }
    case "TRIGGER_ACTIVATED": {
      if (
        event.payload.activated !== true ||
        !isPublicCardId(event.payload.cardId)
      ) {
        return null;
      }
      return {
        ...base,
        kind: "TRIGGER",
        cards: [{ cardId: event.payload.cardId }],
      };
    }
    default:
      return null;
  }
}

/** Trash instance ids of the Counter Events played in `events`. */
export function counterEventInstanceIds(
  events: readonly GameEvent[]
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const event of events) {
    if (
      event.type === "COUNTER_USED" &&
      event.payload.type === "event" &&
      event.payload.cardInstanceId
    ) {
      ids.add(event.payload.cardInstanceId);
    }
  }
  return ids;
}

/**
 * The EVENT_ACTIVATED_FROM_HAND a Counter Event publishes after its
 * COUNTER_USED. A Counter reveals on the trash (OPT-1103, PROMPT-SPEC §7.3),
 * never at board center, so this activation has no visual of its own.
 */
export function isCounterEventActivation(
  event: GameEvent,
  counterIds: ReadonlySet<string>
): boolean {
  return (
    event.type === "EVENT_ACTIVATED_FROM_HAND" &&
    !!event.payload.cardInstanceId &&
    counterIds.has(event.payload.cardInstanceId)
  );
}

/** The newest presentable event wins when one accepted action emits a batch. */
export function findLatestSpotlight(
  events: readonly GameEvent[]
): SpotlightPresentation | null {
  const counterIds = counterEventInstanceIds(events);
  let latest: SpotlightPresentation | null = null;
  for (const event of events) {
    if (isCounterEventActivation(event, counterIds)) continue;
    latest = eventToSpotlight(event) ?? latest;
  }
  return latest;
}
