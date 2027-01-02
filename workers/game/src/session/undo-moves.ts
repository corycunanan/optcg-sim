/**
 * OPT-1179: the cards an undo moves, found by comparing the state before the
 * undo with the restored one. The board flies each card back (UNDO-SPEC §6.1).
 *
 * A card that changes zone gets a new instance id (rules 3-1-6), so a card
 * that left one state and appeared in the other is paired by owner and card
 * id, oldest first. DON!! keep their ids, so a DON!! move is a change of zone
 * or of the card it is given to.
 */

import type {
  CardInstance,
  DonInstance,
  GameState,
  LifeCard,
  PlayerState,
  UndoCardMove,
  UndoZone,
} from "../types.js";

interface CardLocation {
  instanceId: string;
  cardId: string;
  owner: 0 | 1;
  zone: UndoZone;
}

interface DonLocation {
  instanceId: string;
  owner: 0 | 1;
  zone: UndoZone;
  attachedTo: string | null;
}

/** Zones whose cards everyone has seen, so a move names its card. */
const PUBLIC_ZONES: ReadonlySet<UndoZone> = new Set([
  "LEADER",
  "CHARACTER",
  "STAGE",
  "TRASH",
  "REMOVED",
]);

function cardLocations(state: GameState): CardLocation[] {
  const locations: CardLocation[] = [];
  state.players.forEach((player: PlayerState, index) => {
    const owner = index as 0 | 1;
    const add = (cards: ReadonlyArray<CardInstance | LifeCard | null>, zone: UndoZone) => {
      for (const card of cards) {
        if (card) locations.push({ instanceId: card.instanceId, cardId: card.cardId, owner, zone });
      }
    };
    add([player.leader], "LEADER");
    add(player.characters, "CHARACTER");
    add([player.stage], "STAGE");
    add(player.hand, "HAND");
    add(player.deck, "DECK");
    add(player.trash, "TRASH");
    add(player.life, "LIFE");
    add(player.removedFromGame, "REMOVED");
  });
  return locations;
}

function donLocations(state: GameState): DonLocation[] {
  const locations: DonLocation[] = [];
  state.players.forEach((player, index) => {
    const owner = index as 0 | 1;
    const add = (dons: readonly DonInstance[], zone: UndoZone, attachedTo: string | null) => {
      for (const don of dons) locations.push({ instanceId: don.instanceId, owner, zone, attachedTo });
    };
    add(player.donDeck, "DON_DECK", null);
    add(player.donCostArea, "DON_COST_AREA", null);
    for (const card of [player.leader, ...player.characters, player.stage]) {
      if (card) add(card.attachedDon, "DON_ATTACHED", card.instanceId);
    }
  });
  return locations;
}

function cardMove(from: CardLocation, to: CardLocation): UndoCardMove {
  const named = PUBLIC_ZONES.has(from.zone) || PUBLIC_ZONES.has(to.zone);
  return {
    owner: to.owner,
    fromInstanceId: from.instanceId,
    toInstanceId: to.instanceId,
    from: from.zone,
    to: to.zone,
    ...(named ? { cardId: to.cardId } : {}),
  };
}

/** Every card and DON!! that is somewhere else in `restored` than in `current`. */
export function diffUndoMoves(current: GameState, restored: GameState): UndoCardMove[] {
  const moves: UndoCardMove[] = [];

  const before = cardLocations(current);
  const after = cardLocations(restored);
  const afterById = new Map(after.map((location) => [location.instanceId, location]));
  const beforeIds = new Set(before.map((location) => location.instanceId));

  const departed: CardLocation[] = [];
  for (const location of before) {
    const match = afterById.get(location.instanceId);
    if (!match) departed.push(location);
    else if (match.zone !== location.zone) moves.push(cardMove(location, match));
  }
  const arrivals = new Map<string, CardLocation[]>();
  for (const location of after) {
    if (beforeIds.has(location.instanceId)) continue;
    const key = `${location.owner}:${location.cardId}`;
    const list = arrivals.get(key) ?? [];
    list.push(location);
    arrivals.set(key, list);
  }
  for (const location of departed) {
    const match = arrivals.get(`${location.owner}:${location.cardId}`)?.shift();
    if (match) moves.push(cardMove(location, match));
  }

  const donAfter = new Map(donLocations(restored).map((don) => [don.instanceId, don]));
  for (const don of donLocations(current)) {
    const match = donAfter.get(don.instanceId);
    if (!match || (match.zone === don.zone && match.attachedTo === don.attachedTo)) continue;
    moves.push({
      owner: don.owner,
      fromInstanceId: don.instanceId,
      toInstanceId: don.instanceId,
      from: don.zone,
      to: match.zone,
      fromAttachedTo: don.attachedTo,
      toAttachedTo: match.attachedTo,
    });
  }
  return moves;
}
