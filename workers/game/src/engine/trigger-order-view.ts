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
import { damagedPlayerOf } from "../../../../shared/game-types.js";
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

/**
 * A plain sentence for the event that fired the group, when it is public:
 * the eyebrow of the "Activate an effect?" row (PROMPT-SPEC §6.5, wording
 * from the copy doc's "Activate an effect?" table, OPT-1124). "your" is the
 * player answering the prompt; the other player's version reads "your
 * opponent's". Undefined for an event the table does not cover, and the
 * client falls back to "Several effects".
 *
 * Hidden information: a card trashed from hand or a Life card added to hand
 * is never named; every card that is named was public when the event fired.
 */
export function eventLabelFor(
  state: GameState,
  trigger: QueuedTrigger | undefined,
  respondingPlayer: 0 | 1,
  cardDb: Map<string, CardData>,
): string | undefined {
  const event = trigger?.triggeringEvent;
  if (!event) return undefined;
  const name = (cardId: string | undefined): string | undefined =>
    cardId ? cardDb.get(cardId)?.name : undefined;
  const nameOfInstance = (instanceId: string | undefined): string | undefined =>
    instanceId ? name(findCardInstance(state, instanceId)?.cardId) : undefined;
  const mine = event.playerIndex === undefined || event.playerIndex === respondingPlayer;
  const your = mine ? "your" : "your opponent's";
  const named = (cardName: string | undefined, rest: string): string | undefined =>
    cardName ? `${cardName} ${rest}` : undefined;
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const text = (key: string): string | undefined =>
    typeof payload[key] === "string" ? (payload[key] as string) : undefined;

  switch (event.type) {
    case "CARD_PLAYED":
      // A played card is public (rule 3-1-2: it enters the field face up).
      return named(name(text("cardId")), "was played");
    case "ATTACK_DECLARED":
      if (!mine) return "Your opponent attacked";
      return named(nameOfInstance(text("attackerInstanceId")), "attacked");
    case "CARD_KO":
      // A K.O.'d card goes to the trash face up, so its name is public.
      return named(name(text("cardId")), "was K.O.'d");
    case "TURN_STARTED":
      return `Start of ${your} turn`;
    case "TURN_ENDED":
      return `End of ${your} turn`;
    case "DON_DETACHED":
      // Only a return to the DON!! deck fires DON_RETURNED_TO_DON_DECK; the
      // Refresh Phase return to the cost area carries no count.
      return payload.to === "COST_AREA" ? undefined : `DON!! returned to ${your} DON!! deck`;
    case "BLOCK_DECLARED":
      return named(nameOfInstance(text("blockerInstanceId")), "blocked");
    case "CARD_STATE_CHANGED": {
      if (payload.newState !== "RESTED") return undefined;
      return named(nameOfInstance(text("cardInstanceId") ?? text("targetInstanceId")), "was rested");
    }
    case "EVENT_ACTIVATED_FROM_HAND": {
      // An Event is revealed as it is activated.
      const eventName = name(text("cardId")) ?? nameOfInstance(text("cardInstanceId"));
      if (!eventName) return undefined;
      return mine ? `You activated ${eventName}` : `Your opponent activated ${eventName}`;
    }
    case "DAMAGE_DEALT": {
      const damaged = damagedPlayerOf(event as { playerIndex: 0 | 1; payload: { damagedPlayerIndex?: 0 | 1 } });
      return damaged === respondingPlayer ? "You took damage" : "Your opponent took damage";
    }
    case "CARD_TRASHED": {
      // A card trashed from hand is not named (OPT-1124 acceptance).
      if (payload.from === "HAND") return `A card was trashed from ${your} hand`;
      if (payload.sourceZone === "CHARACTER") return named(name(text("cardId")), "left the field");
      return undefined;
    }
    case "CARD_RETURNED_TO_DECK":
    case "CARD_ADDED_TO_LIFE":
      // The card was public on the field; where it went may not be.
      return payload.sourceZone === "CHARACTER"
        ? named(name(text("cardId")), "left the field")
        : undefined;
    case "CARD_RETURNED_TO_HAND":
      return payload.sourceZone === undefined || payload.sourceZone === "CHARACTER"
        ? named(name(text("cardId")), "returned to hand")
        : undefined;
    case "CARD_REMOVED_FROM_LIFE":
      return "A Life card was removed";
    case "TRIGGER_ACTIVATED":
      return "A [Trigger] was activated";
    case "COMBAT_VICTORY":
      return named(nameOfInstance(text("cardInstanceId")), "won its battle");
    case "CHARACTER_BATTLES":
      return named(nameOfInstance(text("cardInstanceId")), "battled");
    case "END_OF_BATTLE":
      return "End of battle";
    case "DON_GIVEN_TO_CARD": {
      const recipient = nameOfInstance(text("targetInstanceId"));
      return recipient ? `DON!! was given to ${recipient}` : undefined;
    }
    case "DRAW_OUTSIDE_DRAW_PHASE": {
      const count = typeof payload.count === "number" ? payload.count : 1;
      const cards = count === 1 ? "a card" : `${count} cards`;
      return mine ? `You drew ${cards}` : `Your opponent drew ${cards}`;
    }
    case "LIFE_COUNT_BECOMES_ZERO":
      return mine ? "Your Life reached 0" : "Your opponent's Life reached 0";
    case "CARD_ADDED_TO_HAND_FROM_LIFE":
      // The Life card is not named: it went to a hand.
      return `A Life card was added to ${your} hand`;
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
