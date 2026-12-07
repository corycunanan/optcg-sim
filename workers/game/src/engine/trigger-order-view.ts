/**
 * OPT-1108 — per-effect details for the trigger-order prompt, the
 * "Activate an effect?" row of PROMPT-SPEC §6.5.
 *
 * The prompt itself carries only a choice id and a "Name: text" label per
 * effect. The row needs to know, per effect, whether it is required, whether
 * it has a cost, which card and which printed effect line it is, and where the
 * source card is now (a card that left the field has a new instance id, so the
 * card id is the stable handle).
 *
 * Derived when the prompt is sent, from the AWAITING_TRIGGER_ORDER_SELECTION
 * frame that owns the prompt. Nothing here is written into game state, so the
 * persisted prompt schema and the pinned writer corpora are untouched.
 *
 * Hidden information: the prompt goes only to the player who answers it, and
 * the effects it lists are that player's own. An entry whose source is a
 * hidden card of the *other* player is left out rather than named.
 */
import type {
  TriggerOrderEntry,
  TriggerOrderView,
  TriggerOrderZone,
} from "../../../../shared/game-types.js";
import type {
  CardData,
  CardInstance,
  GameState,
  PendingPromptState,
  QueuedTrigger,
} from "../types.js";
import { findCardInstance } from "./state.js";
import { withStableOrderingIds } from "./trigger-ordering.js";

const FIELD_ZONES = new Set<TriggerOrderZone>(["LEADER", "CHARACTER", "STAGE"]);
const HIDDEN_ZONES = new Set<TriggerOrderZone>(["HAND", "DECK", "LIFE"]);

function zoneOf(zone: string | undefined): TriggerOrderZone {
  switch (zone) {
    case "LEADER":
    case "CHARACTER":
    case "STAGE":
    case "HAND":
    case "DECK":
    case "TRASH":
    case "LIFE":
      return zone;
    default:
      return "REMOVED";
  }
}

/**
 * The source card id of a trigger whose source may have left its zone. The
 * queued snapshot is authoritative; the event log is the fallback, the same
 * lookup the prompt's `sourceEffectDescription` already uses.
 */
function sourceCardId(state: GameState, trigger: QueuedTrigger): string | undefined {
  const live = findCardInstance(state, trigger.sourceCardInstanceId);
  if (live) return live.cardId;
  if (trigger.sourceSnapshot?.cardId) return trigger.sourceSnapshot.cardId;
  for (let i = state.eventLog.length - 1; i >= 0; i--) {
    const payload = state.eventLog[i].payload as
      | { cardInstanceId?: string; cardId?: string }
      | undefined;
    if (payload?.cardInstanceId === trigger.sourceCardInstanceId && payload.cardId) {
      return payload.cardId;
    }
  }
  return undefined;
}

/**
 * The card a trigger's source is now. A zone move gives the card a new
 * instance id, so a source that left the field (its own [On K.O.], say) is
 * followed through the event log's `newCardInstanceId` links to wherever it
 * went: the row then reads "In trash" rather than "Removed from game".
 */
function currentSource(state: GameState, instanceId: string): CardInstance | null {
  let id = instanceId;
  const seen = new Set<string>([id]);
  for (const event of state.eventLog) {
    const payload = event.payload as
      | { cardInstanceId?: string; newCardInstanceId?: string }
      | undefined;
    const next = payload?.newCardInstanceId;
    if (payload?.cardInstanceId === id && next && !seen.has(next)) {
      seen.add(next);
      id = next;
    }
  }
  return findCardInstance(state, id);
}

/** A plain sentence for the event that fired the group, when it is public. */
function eventLabelFor(
  state: GameState,
  trigger: QueuedTrigger | undefined,
  respondingPlayer: 0 | 1,
  cardDb: Map<string, CardData>,
): string | undefined {
  const event = trigger?.triggeringEvent;
  if (!event) return undefined;
  const name = (cardId: string | undefined): string | undefined =>
    cardId ? cardDb.get(cardId)?.name : undefined;
  const nameOfInstance = (instanceId: string): string | undefined =>
    name(findCardInstance(state, instanceId)?.cardId);
  switch (event.type) {
    case "CARD_PLAYED": {
      // A played card is public (rule 3-1-2: it enters the field face up).
      const cardName = name(event.payload?.cardId);
      return cardName ? `${cardName} was played` : undefined;
    }
    case "ATTACK_DECLARED": {
      if (event.playerIndex !== undefined && event.playerIndex !== respondingPlayer) {
        return "Your opponent attacked";
      }
      const attacker = event.payload ? nameOfInstance(event.payload.attackerInstanceId) : undefined;
      return attacker ? `${attacker} attacked` : undefined;
    }
    case "CARD_KO": {
      // A K.O.'d card goes to the trash face up, so its name is public.
      const cardName = name(event.payload?.cardId);
      return cardName ? `${cardName} was K.O.'d` : undefined;
    }
    default:
      return undefined;
  }
}

export function buildTriggerOrderView(
  state: GameState,
  prompt: PendingPromptState,
  cardDb: Map<string, CardData>,
): TriggerOrderView | undefined {
  const { options } = prompt;
  if (options.promptType !== "PLAYER_CHOICE") return undefined;
  const top = state.effectStack.at(-1);
  if (top?.phase !== "AWAITING_TRIGGER_ORDER_SELECTION") return undefined;
  if (typeof prompt.resumeContext === "string" && prompt.resumeContext !== top.id) {
    return undefined;
  }

  const triggers = withStableOrderingIds(
    top.triggerOrderingGroup?.triggers ?? top.simultaneousTriggers,
  );
  const byChoiceId = new Map(triggers.map((trigger) => [trigger.orderingId, trigger]));

  const entries: TriggerOrderEntry[] = [];
  for (const choice of options.choices) {
    const trigger = byChoiceId.get(choice.id);
    if (!trigger) continue; // the "done" choice, or a choice with no trigger
    const cardId = sourceCardId(state, trigger);
    if (!cardId) continue;
    const live = currentSource(state, trigger.sourceCardInstanceId);
    const zone = zoneOf(live?.zone);
    if (HIDDEN_ZONES.has(zone) && trigger.controller !== prompt.respondingPlayer) continue;

    const block = trigger.effectBlock;
    const effectIndex = cardDb
      .get(cardId)
      ?.effectSchema?.effects.findIndex((candidate) => candidate.id === block.id);
    entries.push({
      choiceId: choice.id,
      cardId,
      ...(live && FIELD_ZONES.has(zone) ? { instanceId: live.instanceId } : {}),
      effectBlockId: block.id,
      ...(effectIndex !== undefined && effectIndex >= 0 ? { effectIndex } : {}),
      required: block.flags?.optional !== true,
      hasCost: (block.costs?.length ?? 0) > 0,
      zone,
    });
  }
  if (entries.length === 0) return undefined;

  const eventLabel = eventLabelFor(state, triggers[0], prompt.respondingPlayer, cardDb);
  return { ...(eventLabel ? { eventLabel } : {}), entries };
}

/** Attach the view to a trigger-order prompt; any other prompt is unchanged. */
export function withTriggerOrderView(
  state: GameState,
  prompt: PendingPromptState,
  cardDb: Map<string, CardData>,
): PendingPromptState {
  const view = buildTriggerOrderView(state, prompt, cardDb);
  if (!view || prompt.options.promptType !== "PLAYER_CHOICE") return prompt;
  return { ...prompt, options: { ...prompt.options, triggerOrder: view } };
}
