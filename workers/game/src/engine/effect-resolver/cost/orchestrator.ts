import { hasNativeCostSemantics, retainsReplacedCostPrefix } from "../../native-cost-semantics.js";
import { buildDonIdentityPlans } from "../don-identity-plans.js";
import { decodeDonReturnIds } from "../actions/don.js";
import { canonicalCostReplacementReplay, fixedCostExitTarget } from "./replacement-replay.js";
import { insertFrameAt } from "../../damage-frames.js";
/** Iterative cost payment orchestration and suspension. */
import type { Cost, CostResult, EffectBlock } from "../../effect-types.js";
import type { CardData, EffectStackFrame, GameState, PendingEvent, PendingPromptState } from "../../../types.js";
import { generateFrameId, pushFrame } from "../../effect-stack.js";
import { isGameTerminated } from "../../terminal.js";
import { runRuleProcessingAfterMove } from "../../defeat.js";
import { checkReplacementForRemoval, materializeReplacementOffer, type ReplacementOffer } from "../../replacements.js";
import type { CostSelectionResult } from "../types.js";
import { costResultToEntries } from "../types.js";
import type { EffectResolverServices } from "../services.js";
import { payCosts } from "./payment.js";
import { applyCostSelection } from "./resume.js";
import { costNeedsPlayerSelection } from "./payability.js";
import { isCostSequencePayable } from "./feasibility.js";
import {
  applyCostTransactionState,
  captureCostTransactionState,
  captureCostExpectedRoot,
  type CostTransactionState,
} from "./transaction.js";
import { computeCostTargets, costSelectionCount, getCostCards, resolveAmount } from "./targets.js";
import {
  blockShufflesDeck,
  buildTrashToDeckArrangePrompt,
  deriveBranchLabel,
  getCostCtaLabel,
  getCostLabel,
} from "./prompts.js";

function getDonRestPayoffPerDon(effectBlock: EffectBlock): number | null {
  const payoffs = (effectBlock.actions ?? []).flatMap((action) => {
    if (action.type !== "MODIFY_POWER") return [];
    const amount = action.params?.amount;
    if (
      typeof amount !== "object" ||
      amount.type !== "PER_COUNT" ||
      amount.source !== "DON_RESTED_THIS_WAY"
    ) {
      return [];
    }
    const divisor = amount.divisor ?? 1;
    if (divisor <= 0 || amount.multiplier % divisor !== 0) return [];
    return [amount.multiplier / divisor];
  });
  return payoffs.length === 1 ? payoffs[0] : null;
}

/**
 * Pay costs iteratively. Auto-payable costs are paid inline.
 * Selection-based costs push a stack frame and return a prompt.
 */
export function payCostsWithSelection(
  state: GameState,
  costs: Cost[],
  startIndex: number,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
  sourceCardInstanceId: string,
  effectBlock: EffectBlock,
  services: EffectResolverServices,
  effectDescription?: string,
  transactionBaseline?: CostTransactionState,
  priorEvents: PendingEvent[] = [],
): CostSelectionResult {
  const events: PendingEvent[] = [...priorEvents];
  let nextState = state;
  const baseline = transactionBaseline ?? captureCostTransactionState(state);
  // OPT-862: a terminal checkpoint during payment ends the game with the
  // paid costs standing. Never roll back to the IN_PROGRESS baseline: the
  // rollback would restore the deck that decided the defeat.
  const terminated = (): CostSelectionResult => ({ state: nextState, events, costResult });
  const cannotPay = (): CostSelectionResult => {
    if (isGameTerminated(nextState)) return terminated();
    return {
      state: applyCostTransactionState(nextState, baseline),
      events: [],
      cannotPay: true,
    };
  };
  /** Rule-processing checkpoint after a committed payment (9-1-2). */
  const ruleProcessingAfterPayment = (before: Pick<GameState, "players">): boolean => {
    nextState = runRuleProcessingAfterMove(before, nextState, {}, cardDb);
    return isGameTerminated(nextState);
  };
  let suspendedCostOwnerId: string | undefined;
  const pushCostFrame = (
    frame: EffectStackFrame,
    stagedState: GameState = nextState,
    ownerIndex?: number,
  ): void => {
    suspendedCostOwnerId = frame.id;
    const owned = {
      ...frame,
      effectDescription,
      accumulatedEvents: [...events],
      costTransactionState: captureCostTransactionState(stagedState),
    };
    nextState = ownerIndex === undefined ? pushFrame(nextState, owned) : insertFrameAt(nextState, ownerIndex, owned);
  };
  const suspend = (pendingPrompt: PendingPromptState, offer?: ReplacementOffer, committedReplacement = false, replacementSuspension = false): CostSelectionResult => {
    if (isGameTerminated(nextState)) return terminated();
    // OPT-963: an optional cost-exit replacement offer gets its REPLACEMENT
    // frame on top of the cost frame pushed just before.
    // Accepted mandatory substitutes already execute on the root baseline.
    // Their prefix and use marker are committed; staged payment stays on COST.
    const offered = materializeReplacementOffer(
      (hasNativeCostSemantics(nextState) && committedReplacement) || (replacementSuspension && retainsReplacedCostPrefix(nextState)) ? nextState : applyCostTransactionState(nextState, baseline),
      pendingPrompt,
      offer,
    );
    if (hasNativeCostSemantics(offered.state)) {
      const expected = captureCostExpectedRoot(offered.state);
      offered.state = {
        ...offered.state,
        effectStack: offered.state.effectStack.map((frame) =>
          frame.id === suspendedCostOwnerId
            ? { ...frame, costExpectedRoot: expected }
            : frame
        ),
      };
    }
    return {
      state: offered.state,
      events: [],
      pendingPrompt: offered.pendingPrompt,
    };
  };
  const costResult: CostResult = {
    donRestedCount: 0,
    cardsTrashedCount: 0,
    cardsReturnedCount: 0,
    cardsPlacedToDeckCount: 0,
    charactersKoCount: 0,
    cardsTrashedInstanceIds: [],
    cardsReturnedInstanceIds: [],
    charactersKoInstanceIds: [],
    donGivenCount: 0,
    donGivenInstanceIds: [],
  };

  // OPT-798: rule 8-3-1-3 — when the remaining activation cost cannot be
  // paid in full (in printed order, rule 8-3-1-1), none of it is paid. Check
  // the whole suffix before prompting for the first selection so a player is
  // never asked to pick a payment that must then be rolled back (e.g.
  // OP04-055: an [Ice Oni] in hand but no cost ≤4 Character on either field).
  // A selection resumed into this call may already have emptied a deck.
  if (ruleProcessingAfterPayment(baseline)) return terminated();

  if (!isCostSequencePayable(
    state,
    costs.slice(startIndex),
    controller,
    cardDb,
    sourceCardInstanceId,
  )) {
    return cannotPay();
  }

  // Use a mutable copy so CHOOSE_ONE_COST auto-select can replace the slot.
  const workingCosts = [...costs];
  for (let i = startIndex; i < workingCosts.length; i++) {
    const cost = workingCosts[i];

    if (
      (cost.type === "REST_DON" || cost.type === "DON_REST") &&
      cost.amount === "ANY_NUMBER"
    ) {
      const activeDonCount = nextState.players[controller].donCostArea.filter(
        (don) => don.state === "ACTIVE",
      ).length;
      const payoffPerDon = getDonRestPayoffPerDon(effectBlock);
      const amounts = Array.from(
        { length: activeDonCount },
        (_, index) => index + 1,
      ).filter((amount) => {
        const hypotheticalPayment = payCosts(
          nextState,
          [{ ...cost, amount }],
          controller,
          cardDb,
          sourceCardInstanceId,
        );
        if (!hypotheticalPayment) return false;
        return isCostSequencePayable(
          hypotheticalPayment.state,
          workingCosts.slice(i + 1),
          controller,
          cardDb,
          sourceCardInstanceId,
        );
      });
      if (amounts.length === 0) {
        return cannotPay();
      }
      const frameId = generateFrameId(nextState);
      nextState = frameId.state;
      const frame: EffectStackFrame = {
        id: frameId.id,
        sourceCardInstanceId,
        controller,
        effectBlock,
        phase: "AWAITING_COST_SELECTION",
        pausedAction: null,
        remainingActions: effectBlock.actions ?? [],
        resultRefs: [],
        validTargets: amounts.map((amount) => `don-rest:${amount}`),
        costs: workingCosts,
        currentCostIndex: i,
        costsPaid: false,
        oncePerTurnMarked: false,
        costResultRefs: [...costResultToEntries(costResult)],
        pendingTriggers: [],
        simultaneousTriggers: [],
        accumulatedEvents: events,
        costTransactionState: captureCostTransactionState(nextState),
      };
      pushCostFrame(frame);
      if (isGameTerminated(nextState)) {
        return cannotPay();
      }

      const pendingPrompt: PendingPromptState = {
        options: {
          promptType: "PLAYER_CHOICE",
          effectDescription: "Choose how many DON!! cards to rest",
          choices: amounts.map((amount) => ({
            id: `don-rest:${amount}`,
            label: payoffPerDon === null
              ? `Rest ${amount}`
              : `Rest ${amount} → ${payoffPerDon * amount >= 0 ? "+" : ""}${
                payoffPerDon * amount
              }`,
          })),
          confirmOrSkip: true,
        },
        respondingPlayer: controller,
        resumeContext: frame.id,
      };
      return suspend(pendingPrompt);
    }

    // CHOOSE_ONE_COST — present payable options to the player.
    if (cost.type === "CHOOSE_ONE_COST") {
      const options = cost.options ?? [];
      const payableIndices: number[] = [];
      for (let oi = 0; oi < options.length; oi++) {
        if (isCostSequencePayable(
          nextState,
          [options[oi], ...workingCosts.slice(i + 1)],
          controller,
          cardDb,
          sourceCardInstanceId,
        )) {
          payableIndices.push(oi);
        }
      }

      if (payableIndices.length === 0) {
        return cannotPay();
      }

      if (payableIndices.length === 1) {
        // Auto-select: replace slot and retry this index.
        workingCosts[i] = options[payableIndices[0]];
        i--;
        continue;
      }

      const frameId = generateFrameId(nextState);
      nextState = frameId.state;
      const frame: EffectStackFrame = {
        id: frameId.id,
        sourceCardInstanceId,
        controller,
        effectBlock,
        phase: "AWAITING_COST_SELECTION",
        pausedAction: null,
        remainingActions: effectBlock.actions ?? [],
        resultRefs: [],
        validTargets: payableIndices.map((oi) => String(oi)),
        costs: workingCosts,
        currentCostIndex: i,
        costsPaid: false,
        oncePerTurnMarked: false,
        costResultRefs: [...costResultToEntries(costResult)],
        pendingTriggers: [],
        simultaneousTriggers: [],
        accumulatedEvents: events,
      };
      pushCostFrame(frame);
      if (isGameTerminated(nextState)) return cannotPay();

      const pendingPrompt: PendingPromptState = {
        options: {
          promptType: "PLAYER_CHOICE",
          effectDescription: "Choose a cost to pay",
          choices: payableIndices.map((oi) => ({
            id: String(oi),
            label: getCostLabel(options[oi]),
          })),
        },
        respondingPlayer: controller,
        resumeContext: frame.id,
      };
      return suspend(pendingPrompt);
    }

    // CHOICE — branching cost paths; each option is a full Cost[].
    if (cost.type === "CHOICE") {
      const payableBranchIndices: number[] = [];
      for (let bi = 0; bi < cost.options.length; bi++) {
        const branchPayable = isCostSequencePayable(
          nextState,
          [...cost.options[bi], ...workingCosts.slice(i + 1)],
          controller,
          cardDb,
          sourceCardInstanceId,
        );
        if (branchPayable) payableBranchIndices.push(bi);
      }

      if (payableBranchIndices.length === 0) {
        return cannotPay();
      }

      if (payableBranchIndices.length === 1) {
        const branch = cost.options[payableBranchIndices[0]];
        workingCosts.splice(i, 1, ...branch);
        i--;
        continue;
      }

      const frameId = generateFrameId(nextState);
      nextState = frameId.state;
      const frame: EffectStackFrame = {
        id: frameId.id,
        sourceCardInstanceId,
        controller,
        effectBlock,
        phase: "AWAITING_COST_SELECTION",
        pausedAction: null,
        remainingActions: effectBlock.actions ?? [],
        resultRefs: [],
        validTargets: payableBranchIndices.map((bi) => String(bi)),
        costs: workingCosts,
        currentCostIndex: i,
        costsPaid: false,
        oncePerTurnMarked: false,
        costResultRefs: [...costResultToEntries(costResult)],
        pendingTriggers: [],
        simultaneousTriggers: [],
        accumulatedEvents: events,
      };
      pushCostFrame(frame);
      if (isGameTerminated(nextState)) return cannotPay();

      const pendingPrompt: PendingPromptState = {
        options: {
          promptType: "PLAYER_CHOICE",
          effectDescription: "Select how to pay the cost",
          choices: payableBranchIndices.map((bi) => ({
            id: String(bi),
            label: cost.labels?.[bi] ?? deriveBranchLabel(cost.options[bi]),
          })),
        },
        respondingPlayer: controller,
        resumeContext: frame.id,
      };
      return suspend(pendingPrompt);
    }

    // OPT-371: PLACE_FROM_TRASH_TO_DECK — the player chooses WHICH trash
    // cards go back, and for multi-card costs also their ORDER ("in any
    // order"). Ordering is skipped when the block shuffles the deck afterward
    // (e.g. OP05-080) or for a single card.
    //
    // OPT-1079 (PROMPT-SPEC §9): a cost is never auto-paid, even when exactly
    // N of N candidates exist — the player still stages and confirms the
    // payment. A forced selection therefore falls through to the cost prompt
    // below with countMin === countMax === the whole candidate pool.
    if (cost.type === "PLACE_FROM_TRASH_TO_DECK") {
      const amount = resolveAmount(cost);
      const validTargets = computeCostTargets(nextState, cost, controller, cardDb, sourceCardInstanceId);
      if (validTargets.length < amount) {
        return cannotPay();
      }

      // OPT-372: TOP_OR_BOTTOM — the player picks the destination first;
      // the resume handler pins the choice on the cost and re-enters this
      // flow with a concrete position (mirrors CHOOSE_ONE_COST slot
      // replacement, LIFE_TO_HAND-style Top/Bottom choices).
      if (cost.position === "TOP_OR_BOTTOM") {
        const frameId = generateFrameId(nextState);
        nextState = frameId.state;
        const frame: EffectStackFrame = {
          id: frameId.id,
          sourceCardInstanceId,
          controller,
          effectBlock,
          phase: "AWAITING_COST_SELECTION",
          pausedAction: null,
          remainingActions: effectBlock.actions ?? [],
          resultRefs: [],
          validTargets: ["TOP", "BOTTOM"],
          costs: workingCosts,
          currentCostIndex: i,
          costsPaid: false,
          oncePerTurnMarked: false,
          costResultRefs: [...costResultToEntries(costResult)],
          pendingTriggers: [],
          simultaneousTriggers: [],
          accumulatedEvents: events,
        };
        pushCostFrame(frame);
        if (isGameTerminated(nextState)) return cannotPay();
        return suspend({
            options: {
              promptType: "PLAYER_CHOICE",
              effectDescription: "Choose top or bottom of your deck for the placed cards",
              choices: [
                { id: "0", label: "Top" },
                { id: "1", label: "Bottom" },
              ],
            },
            respondingPlayer: controller,
            resumeContext: frame.id,
          });
      }

      const needsSelection = validTargets.length > amount;
      const needsArrange = amount > 1 && !blockShufflesDeck(effectBlock);

      if (!needsSelection && needsArrange) {
        // Every candidate is forced — go straight to the arrange prompt.
        const frameId = generateFrameId(nextState);
        nextState = frameId.state;
        const frame: EffectStackFrame = {
          id: frameId.id,
          sourceCardInstanceId,
          controller,
          effectBlock,
          phase: "AWAITING_COST_SELECTION",
          pausedAction: null,
          remainingActions: effectBlock.actions ?? [],
          resultRefs: [],
          validTargets,
          costs: workingCosts,
          currentCostIndex: i,
          costsPaid: false,
          oncePerTurnMarked: false,
          costResultRefs: [...costResultToEntries(costResult)],
          pendingTriggers: [],
          simultaneousTriggers: [],
          accumulatedEvents: events,
          costArrangeStage: true,
        };
        pushCostFrame(frame);
        if (isGameTerminated(nextState)) return cannotPay();
        return suspend(buildTrashToDeckArrangePrompt(
            nextState, validTargets, controller, frame.id,
            cost.position === "TOP" ? "TOP" : "BOTTOM",
          ));
      }
      // Otherwise the generic cost prompt below stages the selection — the
      // whole pool when it is forced — and the arrange step (if any) is
      // chained by the resume handler after the player confirms.
    }

    // OPT-431/OPT-430: PLACE_SELF_AND_TRASH_TO_DECK — "place this Character
    // and N [matching] from your trash at the bottom of your deck in any
    // order" (OP10-026/027). The self half is fixed to the source card; the
    // player selects WHICH trash cards, then orders the whole group (self +
    // trash) in a single arrange prompt per Comprehensive Rule 3-1-7.
    if (cost.type === "PLACE_SELF_AND_TRASH_TO_DECK" || cost.type === "PLACE_SELF_AND_HAND_TO_DECK") {
      const amount = resolveAmount(cost);
      const player = nextState.players[controller];
      const sourceOnField = cost.type === "PLACE_SELF_AND_HAND_TO_DECK"
        ? player.stage?.instanceId === sourceCardInstanceId
        : player.characters.some((c) => c?.instanceId === sourceCardInstanceId);
      if (!sourceOnField) {
        return cannotPay();
      }
      const trashCandidates = computeCostTargets(nextState, cost, controller, cardDb, sourceCardInstanceId);
      if (trashCandidates.length < amount) {
        return cannotPay();
      }

      const needsSelection = trashCandidates.length > amount;
      const needsArrange = !blockShufflesDeck(effectBlock);

      if (needsSelection) {
        // Stage 1: pick the trash cards. The arrange stage (self + picks)
        // is chained by the resume handler.
        const frameId = generateFrameId(nextState);
        nextState = frameId.state;
        const frame: EffectStackFrame = {
          id: frameId.id,
          sourceCardInstanceId,
          controller,
          effectBlock,
          phase: "AWAITING_COST_SELECTION",
          pausedAction: null,
          remainingActions: effectBlock.actions ?? [],
          resultRefs: [],
          validTargets: trashCandidates,
          costs: workingCosts,
          currentCostIndex: i,
          costsPaid: false,
          oncePerTurnMarked: false,
          costResultRefs: [...costResultToEntries(costResult)],
          pendingTriggers: [],
          simultaneousTriggers: [],
          accumulatedEvents: events,
        };
        pushCostFrame(frame);
        if (isGameTerminated(nextState)) return cannotPay();
        const pendingPrompt: PendingPromptState = {
          options: {
            promptType: "SELECT_TARGET",
            validTargets: trashCandidates,
            countMin: amount,
            countMax: amount,
            effectDescription: getCostLabel(cost),
            ctaLabel: getCostCtaLabel(cost),
            cards: getCostCards(nextState, cost, trashCandidates, controller),
          },
          respondingPlayer: controller,
          resumeContext: frame.id,
        };
        return suspend(pendingPrompt);
      }

      const group = [sourceCardInstanceId, ...trashCandidates];
      if (needsArrange) {
        // Every trash candidate is forced — go straight to ordering the
        // full group (always 2+ cards: self + trash).
        const frameId = generateFrameId(nextState);
        nextState = frameId.state;
        const frame: EffectStackFrame = {
          id: frameId.id,
          sourceCardInstanceId,
          controller,
          effectBlock,
          phase: "AWAITING_COST_SELECTION",
          pausedAction: null,
          remainingActions: effectBlock.actions ?? [],
          resultRefs: [],
          validTargets: group,
          costs: workingCosts,
          currentCostIndex: i,
          costsPaid: false,
          oncePerTurnMarked: false,
          costResultRefs: [...costResultToEntries(costResult)],
          pendingTriggers: [],
          simultaneousTriggers: [],
          accumulatedEvents: events,
          costArrangeStage: true,
        };
        pushCostFrame(frame);
        if (isGameTerminated(nextState)) return cannotPay();
        return suspend(buildTrashToDeckArrangePrompt(
            nextState, group, controller, frame.id,
            cost.position === "TOP" ? "TOP" : "BOTTOM",
          ));
      }

      // Block shuffles afterward — order is moot, pay in default order.
      const beforePayment = nextState;
      const applied = applyCostSelection(nextState, cost, group, controller, cardDb);
      nextState = applied.state;
      events.push(...applied.events);
      costResult.cardsPlacedToDeckCount += group.length;
      if (ruleProcessingAfterPayment(beforePayment)) return terminated();
      continue;
    }

    const nativeDonSelection = hasNativeCostSemantics(nextState) &&
      (cost.type === "DON_MINUS" || cost.type === "VARIABLE_DON_RETURN") &&
      !(typeof cost.amount === "number" && cost.amount <= 0);
    if (costNeedsPlayerSelection(cost) || nativeDonSelection) {
      // Special handling for life costs with TOP_OR_BOTTOM — use PLAYER_CHOICE
      if ((cost.type === "LIFE_TO_HAND" || cost.type === "TRASH_FROM_LIFE") &&
          cost.position === "TOP_OR_BOTTOM") {
        const p = nextState.players[controller];
        if (p.life.length === 0) {
          return cannotPay();
        }

        const frameId = generateFrameId(nextState);
        nextState = frameId.state;
        const frame: EffectStackFrame = {
          id: frameId.id,
          sourceCardInstanceId,
          controller,
          effectBlock,
          phase: "AWAITING_COST_SELECTION",
          pausedAction: null,
          remainingActions: effectBlock.actions ?? [],
          resultRefs: [],
          validTargets: ["TOP", "BOTTOM"],
          costs: workingCosts,
          currentCostIndex: i,
          costsPaid: false,
          oncePerTurnMarked: false,
          costResultRefs: [...costResultToEntries(costResult)],
          pendingTriggers: [],
          simultaneousTriggers: [],
          accumulatedEvents: events,
        };
        pushCostFrame(frame);
        if (isGameTerminated(nextState)) return cannotPay();

        const pendingPrompt: PendingPromptState = {
          options: {
            promptType: "PLAYER_CHOICE",
            effectDescription: cost.type === "TRASH_FROM_LIFE"
              ? "Choose top or bottom of your Life cards to trash"
              : "Choose top or bottom of your Life cards to add to your hand",
            choices: [
              { id: "0", label: "Top" },
              { id: "1", label: "Bottom" },
            ],
          },
          respondingPlayer: controller,
          resumeContext: frame.id,
        };
        return suspend(pendingPrompt);
      }

      // Build valid targets for this cost
      const validTargets = computeCostTargets(nextState, cost, controller, cardDb, sourceCardInstanceId);
      // OPT-824: a GIVE_DON amount counts DON!!; the player picks 1 recipient.
      const amount = costSelectionCount(cost);

      if (validTargets.length < amount) {
        return cannotPay();
      }

      // Positive native7 DON payments offer exact identity plans. Numeric zero
      // stays on the no-action fixed path and never emits positive-bound metadata.
      const donPlan = nativeDonSelection ? buildDonIdentityPlans(nextState, controller, validTargets, amount,
        cost.type === "VARIABLE_DON_RETURN" && cost.amount === undefined ? validTargets.length : amount, cardDb) : null;
      const donChoices = donPlan?.choices ?? [];
      // OPT-1079 (PROMPT-SPEC §9) audit, kept: a proven single DON!! plan is a
      // resource payment, not a pick between candidate cards — the DON!! in the
      // cost area are interchangeable, so there is no staging for the player to
      // confirm. Prompting here would put a Confirm in front of every DON!!
      // spend in the game. "Never auto-pay a cost" governs cost picks, which
      // the branch below always prompts, even at exactly N of N candidates.
      if (donChoices.length === 1) {
        const beforePayment = nextState;
        const ids = decodeDonReturnIds(donChoices[0].id)!;
        const applied = applyCostSelection(nextState, cost, ids, controller, cardDb, sourceCardInstanceId);
        if (applied.events.length === 0) return cannotPay();
        nextState = applied.state;
        events.push(...applied.events);
        if (ruleProcessingAfterPayment(beforePayment)) return terminated();
        continue;
      }
      // Push stack frame for cost selection
      const frameId = generateFrameId(nextState);
      nextState = frameId.state;
      const frame: EffectStackFrame = {
        id: frameId.id,
        sourceCardInstanceId,
        controller,
        effectBlock,
        phase: "AWAITING_COST_SELECTION",
        pausedAction: null,
        remainingActions: effectBlock.actions ?? [],
        resultRefs: [],
        validTargets: [...validTargets, ...donChoices.map(choice => choice.id)],
        costs: workingCosts,
        currentCostIndex: i,
        costsPaid: false,
        oncePerTurnMarked: false,
        costResultRefs: [...costResultToEntries(costResult)],
        pendingTriggers: [],
        simultaneousTriggers: [],
        accumulatedEvents: events,
      };
      pushCostFrame(frame);
      if (isGameTerminated(nextState)) return cannotPay();

      const costLabel = getCostLabel(cost);
      const pendingPrompt: PendingPromptState = {
        options: donPlan ? { promptType: "PLAYER_CHOICE", effectDescription: "Choose which DON!! to return", ...donPlan } : {
          promptType: "SELECT_TARGET",
          validTargets,
          countMin: amount,
          countMax: amount,
          effectDescription: costLabel,
          ctaLabel: getCostCtaLabel(cost),
          cards: getCostCards(nextState, cost, validTargets, controller),
        },
        respondingPlayer: controller,
        resumeContext: frame.id,
      };
      return suspend(pendingPrompt);
    }

    // Fixed-source field exits have no selection prompt, but replacement
    // effects may still suspend their payment (Rule 8-3-1-7). Park the same
    // cost frame used by selectable payments so decline can resume exactly.
    const fixedExitTarget = fixedCostExitTarget(nextState, cost, controller, sourceCardInstanceId);
    if (fixedExitTarget) {
      const replay = hasNativeCostSemantics(nextState) ? canonicalCostReplacementReplay({
        costs: workingCosts, currentCostIndex: i, validTargets: [], sourceCardInstanceId, effectBlock,
      }, { type: "PLAYER_CHOICE", choiceId: "__PAY_FIXED_COST__" }) : null;
      const stagedBeforeReplacement = nextState;
      const replacement = checkReplacementForRemoval(
        retainsReplacedCostPrefix(nextState) ? nextState : applyCostTransactionState(nextState, baseline),
        fixedExitTarget,
        controller,
        cardDb,
        services,
      );
      nextState = replacement.state;
      events.push(...replacement.events);
      if (replacement.pendingPrompt) {
        const frameId = generateFrameId(nextState);
        nextState = frameId.state;
        const frame: EffectStackFrame = {
          id: frameId.id, sourceCardInstanceId, controller, effectBlock,
          phase: "AWAITING_COST_SELECTION", pausedAction: null,
          remainingActions: effectBlock.actions ?? [], resultRefs: [], validTargets: [],
          costs: workingCosts, currentCostIndex: i, costsPaid: false,
          oncePerTurnMarked: false, costResultRefs: [...costResultToEntries(costResult)],
          pendingTriggers: [], simultaneousTriggers: [], accumulatedEvents: events,
          costReplacementAction: replay ?? { type: "PLAYER_CHOICE", choiceId: "__PAY_FIXED_COST__" },
          costReplacementChecked: true,
          ...(hasNativeCostSemantics(nextState) && replacement.replaced ? { costReplacementResolution: "REPLACED" as const } : {}),
        };
        pushCostFrame(frame, stagedBeforeReplacement, hasNativeCostSemantics(nextState) ? stagedBeforeReplacement.effectStack.length : undefined);
        if (isGameTerminated(nextState)) return cannotPay();
        return suspend(replacement.pendingPrompt, replacement.offer, replacement.replaced, true);
      }
      if (replacement.replaced) {
        if (retainsReplacedCostPrefix(nextState)) return { state: nextState, events, costResult, replaced: true };
        return { state: nextState, events: replacement.events, cannotPay: true };
      }
      nextState = stagedBeforeReplacement;
    }

    // Auto-payable cost — use existing payCosts for this single cost
    const beforePayment = nextState;
    const singleResult = payCosts(nextState, [cost], controller, cardDb, sourceCardInstanceId);
    if (!singleResult) {
      return cannotPay();
    }
    nextState = singleResult.state;
    events.push(...singleResult.events);
    if (singleResult.replaced) {
      return { state: nextState, events, costResult, replaced: true };
    }
    costResult.donRestedCount += singleResult.costResult.donRestedCount;
    costResult.cardsTrashedCount += singleResult.costResult.cardsTrashedCount;
    costResult.cardsReturnedCount += singleResult.costResult.cardsReturnedCount;
    costResult.cardsPlacedToDeckCount += singleResult.costResult.cardsPlacedToDeckCount;
    costResult.charactersKoCount += singleResult.costResult.charactersKoCount;
    costResult.cardsTrashedInstanceIds.push(...singleResult.costResult.cardsTrashedInstanceIds);
    costResult.cardsReturnedInstanceIds.push(...singleResult.costResult.cardsReturnedInstanceIds);
    costResult.charactersKoInstanceIds.push(...singleResult.costResult.charactersKoInstanceIds);
    costResult.donGivenCount += singleResult.costResult.donGivenCount;
    costResult.donGivenInstanceIds.push(...singleResult.costResult.donGivenInstanceIds);
    // OPT-862: a MILL (or any deck-emptying) cost ends play before the next
    // cost is paid, so no later cost, action or prompt runs.
    if (ruleProcessingAfterPayment(beforePayment)) return terminated();
  }

  return { state: nextState, events, costResult };
}
