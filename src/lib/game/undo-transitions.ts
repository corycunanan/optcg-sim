import type { GameEvent, UndoCardMove, UndoZone } from "@shared/game-types";
import { boardZonePrefix } from "@/components/game/board-layout/board-geometry";
import type { ZonePositionRegistry } from "@/contexts/zone-position-context";
import type { CardTransition } from "@/hooks/use-card-transitions";
import { cardStagger } from "@/lib/motion";

/** The id the worker puts in place of a card this viewer may not see. */
const HIDDEN = "hidden";

/** Board zone a pile or field zone names, when the card's own slot is not in
 *  the registry (the card left it, or it sits in a pile). Characters fall
 *  back to the middle slot, as the other field events do. */
function zoneKeyFor(zone: UndoZone, prefix: "p" | "o"): string | null {
  switch (zone) {
    case "HAND":
      return `${prefix}-hand`;
    case "DECK":
      return `${prefix}-deck`;
    case "TRASH":
      return `${prefix}-trash`;
    case "LIFE":
      return `${prefix}-life`;
    case "LEADER":
      return `${prefix}-leader`;
    case "STAGE":
      return `${prefix}-stage`;
    case "CHARACTER":
      return `${prefix}-char-2`;
    case "DON_DECK":
      return `${prefix}-don-deck`;
    case "DON_COST_AREA":
      return `${prefix}-don`;
    default:
      return null;
  }
}

function placeOf(
  zone: UndoZone,
  instanceId: string,
  attachedTo: string | null | undefined,
  prefix: "p" | "o",
  registry: ZonePositionRegistry | null,
): string | null {
  const host = zone === "DON_ATTACHED" ? attachedTo : instanceId;
  const registered = host && host !== HIDDEN ? registry?.getCardZone(host) : null;
  if (registered) return registered;
  return zone === "DON_ATTACHED" ? `${prefix}-leader` : zoneKeyFor(zone, prefix);
}

function isDonZone(zone: UndoZone): boolean {
  return zone === "DON_DECK" || zone === "DON_COST_AREA" || zone === "DON_ATTACHED";
}

/** Whether a card shows its back at this end of the move, for this viewer. */
function faceDownAt(zone: UndoZone, instanceId: string, cardId: string | null): boolean {
  return cardId === null || instanceId === HIDDEN || zone === "DECK" || zone === "LIFE";
}

function donTransition(
  move: UndoCardMove,
  from: string,
  to: string,
  base: Pick<CardTransition, "id" | "playerIndex" | "startedAt" | "delay">,
): CardTransition | null {
  const shared = { ...base, cardId: null, fromZoneKey: from, toZoneKey: to };
  if (move.to === "DON_ATTACHED" && move.toAttachedTo) {
    return {
      ...shared,
      instanceId: null,
      kind: "don-attach",
      targetInstanceId: move.toAttachedTo,
    };
  }
  if (move.from === "DON_ATTACHED" && move.fromAttachedTo && move.to === "DON_COST_AREA") {
    return {
      ...shared,
      instanceId: move.toInstanceId,
      kind: "don-return",
      targetInstanceId: move.fromAttachedTo,
    };
  }
  const donInstanceId = move.to === "DON_COST_AREA" ? move.toInstanceId : move.fromInstanceId;
  return {
    ...shared,
    instanceId: null,
    kind: "don-move",
    ...(donInstanceId ? { donInstanceId } : {}),
    sourceFaceDown: move.from === "DON_DECK",
    destinationFaceDown: move.to === "DON_DECK",
  };
}

/**
 * OPT-1179: an undo flies every card the restore moved back to where it was,
 * one after another. Only zone moves play: battle flourishes and event beats
 * are never run in reverse (UNDO-SPEC §6).
 */
export function undoTransitions(
  event: Extract<GameEvent, { type: "UNDO_APPLIED" }>,
  bottomPlayerIndex: 0 | 1,
  registry: ZonePositionRegistry | null,
  nextId: () => string,
): CardTransition[] {
  const startedAt = Date.now();
  const out: CardTransition[] = [];
  for (const move of event.payload.moves) {
    const prefix = boardZonePrefix(move.owner, bottomPlayerIndex);
    const from = placeOf(move.from, move.fromInstanceId, move.fromAttachedTo, prefix, registry);
    const to = placeOf(move.to, move.toInstanceId, move.toAttachedTo, prefix, registry);
    if (!from || !to || from === to) continue;
    const base = {
      id: nextId(),
      playerIndex: move.owner,
      startedAt,
      delay: (out.length * cardStagger.drawMs) / 1000,
    };
    if (isDonZone(move.from) || isDonZone(move.to)) {
      const don = donTransition(move, from, to, base);
      if (don) out.push(don);
      continue;
    }
    const cardId = move.cardId && move.cardId !== HIDDEN ? move.cardId : null;
    out.push({
      ...base,
      cardId,
      instanceId: move.toInstanceId === HIDDEN ? null : move.toInstanceId,
      fromZoneKey: from,
      toZoneKey: to,
      sourceFaceDown: faceDownAt(move.from, move.fromInstanceId, cardId),
      destinationFaceDown: faceDownAt(move.to, move.toInstanceId, cardId),
    });
  }
  return out;
}
