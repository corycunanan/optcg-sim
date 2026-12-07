/** Pure cost payability predicates. */
import { hasStructuralCostSemantics } from "../../native-cost-semantics.js";
import type { Cost } from "../../effect-types.js";
import type { CardData, GameState } from "../../../types.js";
import { matchesFilter } from "../../conditions.js";
import { isProhibitedForCard } from "../../prohibitions.js";
import { computeCostTargets, costSelectionCount, isEitherPlayerStagePlacement, isFixedCostMovementProhibited, lifeCostAmount, resolveAmount } from "./targets.js";

/** True when paying the cost requires a player prompt. */
export function costNeedsPlayerSelection(cost: Cost): boolean {
  switch (cost.type) {
    // Life is an ordered hidden zone — the only choice a life cost can offer
    // is top-vs-bottom (OP03-109). Fixed positions auto-pay in payCosts.
    case "LIFE_TO_HAND":
    case "TRASH_FROM_LIFE":
      return cost.position === "TOP_OR_BOTTOM";
    // OPT-866: the own-Stage form is fixed; the EITHER form ("the owner's
    // deck", OP06-102/111/114) lets the paying player choose a Stage.
    case "PLACE_STAGE_TO_DECK":
      return isEitherPlayerStagePlacement(cost);
    case "PLAY_NAMED_CARD_FROM_HAND":
    case "TRASH_FROM_HAND":
    case "TRASH_NAMED_CARD_FROM_HAND_OR_STAGE":
    case "KO_OWN_CHARACTER":
    case "RETURN_OWN_CHARACTER_TO_HAND":
    case "PLACE_OWN_CHARACTER_TO_DECK":
    case "PLACE_HAND_TO_DECK":
    case "REST_CARDS":
    case "REST_NAMED_CARD":
    case "TRASH_OWN_CHARACTER":
    case "REVEAL_FROM_HAND":
    case "CHOOSE_ONE_COST":
    case "PLACE_FROM_TRASH_TO_DECK":
    case "PLACE_SELF_AND_TRASH_TO_DECK":
    case "PLACE_SELF_AND_HAND_TO_DECK":
    case "ADD_OWN_CHARACTER_TO_LIFE":
    // OPT-824: the player selects the recipient of the given DON!!.
    case "GIVE_DON":
    // OPT-868: the player selects the opponent's Character (and, when it
    // matters, which of the opponent's rested DON!!).
    case "GIVE_OPPONENT_DON_TO_OPPONENT":
      return true;
    // OPT-798: the top N cards of the deck are fixed — no choice to prompt.
    case "MILL":
    case "DON_MINUS":
    case "DON_REST":
    case "VARIABLE_DON_RETURN":
    case "REST_SELF":
    case "TRASH_SELF":
    case "PLACE_SELF_TO_DECK":
    case "RETURN_SELF_TO_HAND":
    case "TRASH_OWN_STAGE":
    case "KO_OWN_STAGE":
    case "LEADER_POWER_REDUCTION":
    case "GIVE_OPPONENT_DON":
    case "RETURN_ATTACHED_DON_TO_COST":
    case "REST_DON":
    case "TURN_LIFE_FACE_UP":
    case "TURN_LIFE_FACE_DOWN":
    case "CHOICE":
      return false;
    default:
      return assertNever(cost);
  }
}

/**
 * OPT-1080 (PROMPT-SPEC §4, §6.4): true when paying this cost is certain to
 * ask the player something, so an optional effect can open on that step and
 * let Skip decline the effect instead of asking "Use this effect?" first.
 *
 * Stricter than `costNeedsPlayerSelection`, which says only that the cost has
 * a choice in principle. The effect has already been activated once the first
 * cost is paid, so a cost that *might* pay itself must keep the separate
 * yes/no step; otherwise the effect could activate with nothing confirmed.
 */
export function costOpensWithPick(cost: Cost): boolean {
  // "Rest any number of your DON!! cards" always asks how many (OP13-001
  // Luffy), even though the amount, not a card, is what is chosen.
  if ((cost.type === "REST_DON" || cost.type === "DON_REST") && cost.amount === "ANY_NUMBER") {
    return true;
  }
  // A CHOOSE_ONE_COST with a single payable option collapses to that option,
  // which may itself be fixed — no prompt is guaranteed.
  if (cost.type === "CHOOSE_ONE_COST") return false;
  // A positive native DON!! payment may prove a single plan and pay it; the
  // predicate below already reads false for those cost types.
  return costNeedsPlayerSelection(cost);
}

/**
 * Single-cost resource oracle for the current state, not an initial-state
 * sequence veto. Earlier printed payments can supply later resources or end
 * prohibitions: use isCostSequencePayable for every multi-cost gate. This
 * predicate cannot establish whether a replacement pays the printed cost.
 * Pure predicate — no state mutation.
 */
export function isCostPayable(
  state: GameState,
  cost: Cost,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
  sourceCardInstanceId?: string,
): boolean {
  if (cost.type === "CHOICE") {
    return cost.options.some((branch) =>
      branch.every((c) => isCostPayable(state, c, controller, cardDb, sourceCardInstanceId)),
    );
  }

  if (cost.type === "CHOOSE_ONE_COST") {
    const opts = cost.options ?? [];
    return opts.some((o) => isCostPayable(state, o, controller, cardDb, sourceCardInstanceId));
  }

  // OPT-961: a fixed movement an activation-time prohibition forbids makes
  // the cost unpayable (rules 1-3-3, 8-3-1-3).
  if (isFixedCostMovementProhibited(state, cost, controller, cardDb, sourceCardInstanceId)) return false;

  // OPT-431: the self half of the compound cost is fixed to the source card —
  // payable only when the source is on the field AND enough matching trash
  // cards exist for the other half.
  if (cost.type === "PLACE_SELF_AND_TRASH_TO_DECK") {
    if (!sourceCardInstanceId) return false;
    const onField = state.players[controller].characters
      .some((c) => c?.instanceId === sourceCardInstanceId);
    if (!onField) return false;
    const targets = computeCostTargets(state, cost, controller, cardDb, sourceCardInstanceId);
    return targets.length >= resolveAmount(cost);
  }

  if (cost.type === "PLACE_SELF_AND_HAND_TO_DECK") {
    if (!sourceCardInstanceId || state.players[controller].stage?.instanceId !== sourceCardInstanceId) return false;
    return computeCostTargets(state, cost, controller, cardDb, sourceCardInstanceId).length >= 1;
  }

  if (costNeedsPlayerSelection(cost)) {
    if ((cost.type === "LIFE_TO_HAND" || cost.type === "TRASH_FROM_LIFE") &&
        cost.position === "TOP_OR_BOTTOM") {
      return state.players[controller].life.length >= resolveAmount(cost);
    }
    const targets = computeCostTargets(state, cost, controller, cardDb, sourceCardInstanceId);
    const amt = cost.type === "REST_CARDS" && cost.amount === "ANY_NUMBER"
      ? 1
      : costSelectionCount(cost);
    return targets.length >= amt;
  }

  const player = state.players[controller];
  switch (cost.type) {
    case "DON_MINUS": {
      if (hasStructuralCostSemantics(state)) {
        return computeCostTargets(state, cost, controller, cardDb, sourceCardInstanceId).length >= resolveAmount(cost);
      }
      const amt = resolveAmount(cost, 0);
      if (cost.filter?.is_active === true || cost.filter?.state === "ACTIVE") {
        return player.donCostArea.filter((d) => d.state === "ACTIVE").length >= amt;
      }
      const allFieldDon = [
        ...player.donCostArea,
        ...player.leader.attachedDon,
        ...player.characters.filter(Boolean).flatMap((c) => c!.attachedDon),
      ];
      return allFieldDon.length >= amt;
    }

    case "DON_REST":
    case "REST_DON": {
      if (cost.amount === "ANY_NUMBER") return true;
      const amt = resolveAmount(cost);
      if (amt === 0) return false;
      return player.donCostArea.filter((d) => d.state === "ACTIVE").length >= amt;
    }

    case "VARIABLE_DON_RETURN": {
      if (hasStructuralCostSemantics(state)) {
        return computeCostTargets(state, cost, controller, cardDb, sourceCardInstanceId).length >= resolveAmount(cost);
      }
      const amt = resolveAmount(cost, 0);
      if (amt === 0) return true;
      return player.donCostArea.filter((d) => !d.attachedTo).length >= amt;
    }

    case "REST_SELF": {
      // A target-bearing REST_SELF rests the targeted card, not the source —
      // the schema convention for "rest your Leader" costs (OP04-081/094 etc.).
      // Payable iff that card is active and not prohibited from resting.
      if (cost.target?.type === "YOUR_LEADER") {
        const leader = player.leader;
        if (leader.state !== "ACTIVE") return false;
        return !isProhibitedForCard(state, leader.instanceId, "CANNOT_BE_RESTED", cardDb, { cause: "COST", causingController: controller, sourceCardInstanceId });
      }
      // OPT-250: a source under CANNOT_BE_RESTED can't pay this cost
      // (qa_op13.md:77-79 — [Activate: Main] rest-self effects are gated).
      if (!sourceCardInstanceId) return false;
      const source = player.leader.instanceId === sourceCardInstanceId
        ? player.leader
        : player.characters.find((card) => card?.instanceId === sourceCardInstanceId)
          ?? (player.stage?.instanceId === sourceCardInstanceId ? player.stage : null);
      if (!source || source.state !== "ACTIVE") return false;
      if (isProhibitedForCard(state, sourceCardInstanceId, "CANNOT_BE_RESTED", cardDb, { cause: "COST", causingController: controller, sourceCardInstanceId })) return false;
      return true;
    }

    case "TRASH_SELF": {
      if (!sourceCardInstanceId) return false;
      for (let pIdx = 0; pIdx < 2; pIdx++) {
        const p = state.players[pIdx as 0 | 1];
        if (p.characters.some((c) => c?.instanceId === sourceCardInstanceId)) return true;
        if (p.stage?.instanceId === sourceCardInstanceId) return true;
      }
      return false;
    }

    case "PLACE_SELF_TO_DECK":
    case "RETURN_SELF_TO_HAND": {
      // OPT-454 / OPT-1051: payable only while the source Character is on
      // the field (rule 8-3-1-3: another Character cannot pay it).
      if (!sourceCardInstanceId) return false;
      return player.characters.some((c) => c?.instanceId === sourceCardInstanceId);
    }

    case "LIFE_TO_HAND":
    case "TRASH_FROM_LIFE": {
      const amt = lifeCostAmount(cost, player.life.length);
      return player.life.length >= amt;
    }

    case "MILL": {
      // OPT-798: "trash N cards from the top of your deck:" is payable only
      // with N or more cards in the deck — never a partial mill
      // (rule 8-3-1-3; qa_eb01.md EB01-051: ≤1 card in deck cannot use it).
      return player.deck.length >= resolveAmount(cost);
    }

    case "TURN_LIFE_FACE_UP": {
      const amt = resolveAmount(cost);
      return lifeFaceCostCandidates(player.life, cost.position, amt).filter((l) => l.face === "DOWN").length >= amt;
    }

    case "TURN_LIFE_FACE_DOWN": {
      const amt = resolveAmount(cost);
      return lifeFaceCostCandidates(player.life, cost.position, amt).filter((l) => l.face === "UP").length >= amt;
    }

    case "LEADER_POWER_REDUCTION":
      return !!player.leader;

    case "GIVE_OPPONENT_DON": {
      const amt = resolveAmount(cost);
      return player.donCostArea.filter((d) => !d.attachedTo).length >= amt;
    }

    case "PLACE_STAGE_TO_DECK": {
      if (!player.stage) return false;
      if (!cost.filter) return true;
      return matchesFilter(player.stage, cost.filter, cardDb, state, undefined, undefined, controller);
    }

    case "TRASH_OWN_STAGE":
    case "KO_OWN_STAGE": {
      if (!player.stage) return false;
      if (!cost.filter) return true;
      return matchesFilter(player.stage, cost.filter, cardDb, state, undefined, undefined, controller);
    }

    case "RETURN_ATTACHED_DON_TO_COST": {
      if (!sourceCardInstanceId) return false;
      const amt = resolveAmount(cost);
      for (let pIdx = 0; pIdx < 2; pIdx++) {
        const p = state.players[pIdx as 0 | 1];
        const charIdx = p.characters.findIndex((c) => c?.instanceId === sourceCardInstanceId);
        if (charIdx !== -1) return p.characters[charIdx]!.attachedDon.length >= amt;
        if (p.leader?.instanceId === sourceCardInstanceId) return p.leader.attachedDon.length >= amt;
      }
      return false;
    }

    case "TRASH_FROM_HAND":
    case "TRASH_NAMED_CARD_FROM_HAND_OR_STAGE":
    case "PLACE_HAND_TO_DECK":
    case "REVEAL_FROM_HAND":
    case "REST_CARDS":
    case "REST_NAMED_CARD":
    case "KO_OWN_CHARACTER":
    case "TRASH_OWN_CHARACTER":
    case "RETURN_OWN_CHARACTER_TO_HAND":
    case "PLACE_OWN_CHARACTER_TO_DECK":
    case "ADD_OWN_CHARACTER_TO_LIFE":
    case "PLAY_NAMED_CARD_FROM_HAND":
    case "PLACE_FROM_TRASH_TO_DECK":
    case "GIVE_DON":
    case "GIVE_OPPONENT_DON_TO_OPPONENT":
      return true;
    default:
      return assertNever(cost);
  }
}

/**
 * Life cards a TURN_LIFE_FACE_* cost may turn: the top or bottom `amount`
 * cards for a TOP / BOTTOM position ("turn 1 card from the top or bottom of
 * your Life cards", ST36-005, is a CHOICE of the two), otherwise any card.
 */
export function lifeFaceCostIndices(lifeCount: number, position: string | undefined, amount: number): number[] {
  const all = Array.from({ length: lifeCount }, (_, i) => i);
  if (position === "TOP") return all.slice(0, amount);
  if (position === "BOTTOM") return all.slice(Math.max(0, lifeCount - amount)).reverse();
  return all;
}

function lifeFaceCostCandidates<T>(life: readonly T[], position: string | undefined, amount: number): T[] {
  return lifeFaceCostIndices(life.length, position, amount).map((i) => life[i]);
}

function assertNever(value: never): never {
  throw new Error(`Unhandled cost type: ${JSON.stringify(value)}`);
}
