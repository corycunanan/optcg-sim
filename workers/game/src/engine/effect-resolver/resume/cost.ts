import { prepareResumeProvenance, settleResumeProvenance, abandonedResume } from "../resume-provenance.js";
import { hasNativeCostSemantics, retainsReplacedCostPrefix } from "../../native-cost-semantics.js";
import { canonicalCostReplacementReplay, lifeDestinationChoiceId, isLifeDestinationChoiceId, parseLifeDestinationChoiceId, FIELD_EXIT_COSTS } from "../cost/replacement-replay.js";
import { updateFrameById } from "../../damage-frames.js";
import { decodeDonReturnIds } from "../actions/don.js";
import { finishReplacedLifeCost } from "../cost/replaced.js";
import { isGameTerminated } from "../../terminal.js";
import { runRuleProcessing, runRuleProcessingAfterMove } from "../../defeat.js";
import { completeHandTrashCostSources, handTrashEvent, isHandTrashByEffect } from "../../hand-trash.js";
import {
  updateEffectContinuation,
  withdrawUnactivatedTrashMain,
} from "../event-activation.js";
import { effectSourceIdentity } from "../../effect-source.js";
import { EFFECT_SOURCE_SNAPSHOT_REF } from "../../effect-types.js";
/**
 * AWAITING_COST_SELECTION resume — handles the player's response to a cost
 * prompt (CHOOSE_ONE_COST branch pick, CHOICE branch pick, LIFE_TO_HAND
 * position, or generic SELECT_TARGET cost payment). Each branch either
 * re-enters payCostsWithSelection with the chosen/replaced cost, or applies
 * the target selection directly, then continues paying any remaining costs
 * and finally executes the effect's action chain.
 */

import { namedPlayCandidates, payNamedPlay } from "../cost/named-play.js";
import { trashCharacter } from "../card-mutations.js";
import { retainEventsOnFrame, publishCommittedEvents } from "./events.js";
import type {
  ChoiceCost,
  Cost,
  CostResult,
  EffectResult,
  SimpleCost,
} from "../../effect-types.js";
import { isOncePerTurnBlock } from "../../effect-types.js";
import type {
  CardData,
  GameState,
  GameAction,
  PendingEvent,
  EffectStackFrame,
} from "../../../types.js";
import { popFrame, peekFrame, updateTopFrame } from "../../effect-stack.js";
import { scanEventsForTriggers } from "../../trigger-ordering.js";
import { markOncePerTurnUsed } from "../action-utils.js";
import {
  payCostsWithSelection,
  payCosts,
  applyCostSelection,
  blockShufflesDeck,
  buildTrashToDeckArrangePrompt,
} from "../cost-handler.js";
import { COST_DON_GIVEN_REF, costResultToEntries, costResultRefsFromEntries } from "../types.js";
import {
  computeCostTargets,
  costSelectionCount,
  isOpponentLifePlacement,
  donIdentityChoiceMatters,
  opponentRestedCostDon,
} from "../cost/targets.js";

/**
 * OPT-868: marker kept in a GIVE_OPPONENT_DON_TO_OPPONENT frame's
 * validTargets while the payer picks which rested DON!! to give. It binds the
 * already-chosen opponent Character to the DON!! step (never offered to the
 * client, which only sees the DON!! ids) and survives session restore.
 */
const OPPONENT_DON_RECIPIENT_PREFIX = "cost-opp-don-recipient:";
import { getCostCtaLabel } from "../cost/prompts.js";

import { postCostConditionsMet } from "../post-cost.js";
import type { HandlerResult, EffectResolverServices } from "../types.js";
import {
  checkReplacementForKO,
  checkReplacementForRemoval,
  materializeReplacementOffer,
  type ReplacementOffer,
} from "../../replacements.js";
import { getEventCardInstanceId, replacePendingEventReferences } from "../../events.js";
import { transitionCards } from "../../zone-transition.js";
import {
  applyCostTransactionState,
  enterCostTransactionState,
  captureCostTransactionState,
  captureCostExpectedRoot,
  costRootMatches,
  stagedProhibitionView,
  type CostTransactionState,
} from "../cost/transaction.js";

/**
 * Frames persisted before OPT-614 have no staged state. Earlier costs are
 * already committed to the root and cannot be reconstructed, so abandon must
 * publish their retained events instead of pretending those mutations rolled
 * back. Result refs cover silent payments such as REST_DON.
 */
function isLegacyCostTransactionFrame(frame: EffectStackFrame): boolean {
  return frame.costTransactionState === undefined && (
    frame.currentCostIndex > 0 ||
    frame.accumulatedEvents.length > 0 ||
    frame.costResultRefs.some(([, result]) => result.count > 0)
  );
}

function eventsForCostAbandon(
  frame: EffectStackFrame,
  additionalEvents: PendingEvent[] = [],
): PendingEvent[] {
  return isLegacyCostTransactionFrame(frame)
    ? [...frame.accumulatedEvents, ...additionalEvents]
    : additionalEvents;
}

export function abortReplacedCost(
  state: GameState,
  frame: EffectStackFrame,
  events: PendingEvent[],
  cardDb: Map<string, CardData>,
  services: EffectResolverServices,
  frameOnStack = true
): HandlerResult {
  const nextState = withdrawUnactivatedTrashMain(
    frameOnStack ? popFrame(state) : state,
    frame
  );
  // OPT-958 mode9: the earlier payment stays paid (8-3-1-3-1), the use is
  // spent (10-2-13-5) and the effect after the colon is skipped (8-3-1-7).
  // The staged payment events were held on the frame and are published now.
  if (retainsReplacedCostPrefix(nextState))
    return finishReplacedLifeCost(
      nextState,
      [...frame.accumulatedEvents, ...events],
      frame.effectBlock,
      frame.sourceCardInstanceId,
      frame.controller,
      frame.pendingTriggers,
      cardDb,
      services,
      new Map(frame.resultRefs),
      frame.triggerOrderingGroup,
      !frame.oncePerTurnMarked &&
        !(nextState.turn.oncePerTurnUsed[frame.effectBlock.id]?.includes(frame.sourceCardInstanceId) ?? false),
    );
  return abandonedResume(services.reportTriggers(
    nextState,
    frame.pendingTriggers,
    cardDb,
    eventsForCostAbandon(frame, events),
  ));
}

/** Consume an explicit result only after all children have finished. The
 * shared drain owns readiness; this helper never searches for another COST.
 * Absent legacy outcomes remain parked and are not silently repaired. */
export function continueReadyCostReplacement(
  state: GameState,
  frame: EffectStackFrame,
  cardDb: Map<string, CardData>,
  services: EffectResolverServices,
): HandlerResult {
  if (state.pendingPrompt || state.effectStack.at(-1)?.id !== frame.id ||
      !frame.costReplacementResolution || !frame.costReplacementAction) {
    return { kind: "continued", state, events: [], resolved: false };
  }
  if (isGameTerminated(state)) return { kind: "terminal", state, events: [], resolved: true };
  if (frame.costReplacementResolution === "REPLACED") {
    // Child substitute events already follow their own existing publication
    // path. Only the owner's legacy-payment event debt belongs to abandon.
    return abortReplacedCost(state, frame, [], cardDb, services);
  }
  const { costReplacementResolution: _consumed, costReplacementAction: replay, ...ready } = frame;
  const nextState = { ...state, effectStack: [...state.effectStack.slice(0, -1), ready] };
  return handleAwaitingCostSelection(nextState, replay!, ready, cardDb, services);
}

/**
 * Merge a new set of cost result refs (from a payCostsWithSelection call)
 * into an accumulated refs map. Concatenates targetInstanceIds and sums
 * counts per key.
 */
function mergeCostRefs(
  accumulated: Map<string, EffectResult>,
  newResult: CostResult | undefined
): Map<string, EffectResult> {
  if (!newResult) return accumulated;
  const newRefs = costResultRefsFromEntries(costResultToEntries(newResult));
  if (!newRefs) return accumulated;
  for (const [key, val] of newRefs) {
    const existing = accumulated.get(key);
    accumulated.set(
      key,
      existing
        ? {
            targetInstanceIds: [
              ...existing.targetInstanceIds,
              ...val.targetInstanceIds,
            ],
            count: existing.count + val.count,
          }
        : val
    );
  }
  return accumulated;
}

/**
 * Shared tail for all AWAITING_COST_SELECTION branches that consumed one cost
 * and now need to pay any remaining costs, then execute the effect's action
 * chain. Runs once the current cost has been resolved.
 */
function finishCostsAndRunActions(
  state: GameState,
  events: PendingEvent[],
  topFrame: EffectStackFrame,
  costRefs: Map<string, EffectResult>,
  controller: 0 | 1,
  sourceCardInstanceId: string,
  cardDb: Map<string, CardData>,
  services: EffectResolverServices
): HandlerResult {
  // OPT-862: rule-processing checkpoint once the costs are paid, before any
  // post-colon action, prompt or trigger drain. A cost that empties the deck
  // ends the game here (9-1-2, 9-2-1-2); the paid cost stands.
  // Compared against the staged state captured before the selection; a
  // legacy frame without one is always checked.
  state = topFrame.costTransactionState
    ? runRuleProcessingAfterMove(topFrame.costTransactionState, state, {}, cardDb)
    : runRuleProcessing(state, {}, cardDb);
  if (isGameTerminated(state)) return { kind: "terminal", state, events, resolved: true };
  const block = topFrame.effectBlock;
  if (isOncePerTurnBlock(block) && !topFrame.oncePerTurnMarked) {
    state = markOncePerTurnUsed(state, block.id, sourceCardInstanceId);
  }

  // Cost prompts preserve the frame's seeded references (notably the exact
  // card that triggered an [On K.O.] effect) separately from cost result
  // references. Recombine both before starting the action chain so paying a
  // selectable cost cannot erase trigger identity.
  const actionRefs = new Map<string, EffectResult>(topFrame.resultRefs);
  for (const [key, value] of costRefs) actionRefs.set(key, value);
  const refsForActions = actionRefs.size > 0 ? actionRefs : undefined;

  // OPT-453: cost payments on the prompt-resume path never flow back through
  // the pipeline's event scan (GameSession keeps resumeResult.state and drops
  // its events) — scan this resume's cost-payment events here so
  // event-watching auto effects (e.g. OP16-041's removed-from-field watcher,
  // OPT-224's becomes-rested watchers) queue exactly as they do when the same
  // cost auto-pays inside a pipeline run. `events` holds only events produced
  // by this resume invocation, so nothing is scanned twice.
  // Canonical hand-trash costs carry count + causal source, not a Character
  // identity. Admit them alongside identity-bearing field exits; legacy
  // bookkeeping events remain excluded. Character-only matchers reject HAND.
  completeHandTrashCostSources(events, state, sourceCardInstanceId, controller, actionRefs);
  const scannable = events.filter(
    (e) =>
    e.type !== "CARD_TRASHED" || Boolean(getEventCardInstanceId(e)) || isHandTrashByEffect(e)
  );
  let pendingTriggers = topFrame.pendingTriggers;
  if (scannable.length > 0) {
    const costScan = scanEventsForTriggers(
      state,
      scannable,
      controller,
      cardDb
    );
    state = costScan.state;
    replacePendingEventReferences(events, scannable, costScan.events);
    if (costScan.triggers.length > 0) {
      pendingTriggers = [...pendingTriggers, ...costScan.triggers];
    }
  }

  // OPT-437: the post-colon "If" gate — costs are fully paid at this point
  // and the chain is about to start; when false, skip every action (the paid
  // cost stands) but still drain queued triggers.
  if (
    !postCostConditionsMet(
      state,
      block,
      sourceCardInstanceId,
      controller,
      cardDb
    )
  ) {
    return services.reportTriggers(
      state,
      pendingTriggers,
      cardDb,
      events
    );
  }

  if (topFrame.remainingActions.length > 0) {
    const stackDepth = state.effectStack.length;
    const chainResult = services.withCommittedEvents(events).executeActionChain(
      state,
      topFrame.remainingActions,
      sourceCardInstanceId,
      controller,
      cardDb,
      refsForActions,
      topFrame.effectDescription,
    );
    state = chainResult.state;
    events.push(...chainResult.events);

    if (chainResult.pendingPrompt) {
      state = retainEventsOnFrame(state, stackDepth, events);
      state = updateEffectContinuation(state, stackDepth, () => ({
        pendingTriggers, triggerOrderingGroup: topFrame.triggerOrderingGroup,
      }));
      return { kind: "waiting",
        state,
        events,
        resolved: false,
        pendingPrompt: chainResult.pendingPrompt,
      };
    }

    // Scan chain events for new triggers (e.g., PLAY_CARD → ON_PLAY)
    if (chainResult.events.length > 0) {
      const chainScan = scanEventsForTriggers(
        state,
        chainResult.events,
        controller,
        cardDb
      );
      state = chainScan.state;
      replacePendingEventReferences(
        events,
        chainResult.events,
        chainScan.events
      );
      if (chainScan.triggers.length > 0) {
        const allTriggers = [...chainScan.triggers, ...pendingTriggers];
        return services.reportTriggers(
          state,
          allTriggers,
          cardDb,
          events
        );
      }
    }
  }

  return services.reportTriggers(
    state,
    pendingTriggers,
    cardDb,
    events
  );
}

/**
 * Resume after a CHOOSE_ONE_COST or CHOICE cost-branch pick. Replaces the
 * current cost slot with the chosen option (CHOOSE_ONE_COST replaces with
 * one cost, CHOICE splices in a branch of 1+ costs), then re-enters
 * payCostsWithSelection at the same index.
 */
function resumeAfterBranchPick(
  state: GameState,
  transactionBaseline: CostTransactionState,
  topFrame: EffectStackFrame,
  replacedCosts: Cost[],
  controller: 0 | 1,
  sourceCardInstanceId: string,
  accumulatedCostRefs: Map<string, EffectResult>,
  cardDb: Map<string, CardData>,
  services: EffectResolverServices
): HandlerResult {
  const events: PendingEvent[] = [...topFrame.accumulatedEvents];
  let nextState = popFrame(state);

  const block = topFrame.effectBlock;
  const resumeResult = payCostsWithSelection(
    nextState,
    replacedCosts,
    topFrame.currentCostIndex,
    controller,
    cardDb,
    sourceCardInstanceId,
    block,
    services,
    topFrame.effectDescription,
    transactionBaseline,
    events,
  );

  if (resumeResult.replaced) {
    return finishReplacedLifeCost(
      resumeResult.state,
      resumeResult.events,
      topFrame.effectBlock,
      sourceCardInstanceId,
      controller,
      topFrame.pendingTriggers,
      cardDb,
      services,
      new Map(topFrame.resultRefs),
      topFrame.triggerOrderingGroup,
    );
  }

  if (resumeResult.cannotPay) {
    return abandonedResume(services.reportTriggers(
      withdrawUnactivatedTrashMain(resumeResult.state, topFrame),
      topFrame.pendingTriggers,
      cardDb,
      eventsForCostAbandon(topFrame, resumeResult.events),
    ));
  }

  nextState = resumeResult.state;
  events.length = 0;
  events.push(...resumeResult.events);

  if (resumeResult.pendingPrompt) {
    const newTop = peekFrame(nextState);
    if (newTop) {
      nextState = updateTopFrame(nextState, {
        resultRefs: topFrame.resultRefs,
        costResultRefs: topFrame.costResultRefs,
        pendingTriggers: topFrame.pendingTriggers,
      });
    }
    return { kind: "waiting",
      state: nextState,
      events,
      resolved: false,
      pendingPrompt: resumeResult.pendingPrompt,
    };
  }

  const mergedRefs = mergeCostRefs(
    new Map(accumulatedCostRefs),
    resumeResult.costResult
  );
  return finishCostsAndRunActions(
    nextState,
    events,
    topFrame,
    mergedRefs,
    controller,
    sourceCardInstanceId,
    cardDb,
    services
  );
}

export function handleAwaitingCostSelection(
  state: GameState,
  action: GameAction,
  topFrame: EffectStackFrame,
  cardDb: Map<string, CardData>,
  services: EffectResolverServices,
): HandlerResult {
  const prepared = prepareResumeProvenance(state, topFrame.sourceCardInstanceId, topFrame.resultRefs, topFrame.effectBlock.actions ?? []);
  const owner = prepared.refs === topFrame.resultRefs ? topFrame : { ...topFrame, resultRefs: prepared.refs };
  const input = owner === topFrame ? prepared.state : { ...prepared.state,
    effectStack: prepared.state.effectStack.map(frame => frame.id === owner.id ? owner : frame) };
  return settleResumeProvenance(state, input, handleAwaitingCostSelectionCore(input, action, owner, cardDb, services));
}

function handleAwaitingCostSelectionCore(
  state: GameState,
  action: GameAction,
  topFrame: EffectStackFrame,
  cardDb: Map<string, CardData>,
  services: EffectResolverServices
): HandlerResult {
  if (
    state.effectStack.some(frame => frame.costExpectedRoot &&
      !costRootMatches(state, frame.costExpectedRoot))
  ) {
    return { kind: "waiting", state, events: [], resolved: false };
  }
  const { sourceCardInstanceId, controller } = topFrame;
  // OPT-1080 (PROMPT-SPEC §4, §6.4): this cost prompt opened the optional
  // effect, so Skip on it declines the effect — the same outcome as declining
  // the old "Use this effect?" step, including rule 10-2-13: the [Once Per
  // Turn] is not used up unless the block is authored lock_on_decline. The
  // staged payment was already rolled back before the prompt suspended, so
  // nothing has to be undone here.
  if (
    topFrame.costDeclineAbandonsEffect &&
    (action.type === "PASS" ||
      (action.type === "PLAYER_CHOICE" && action.choiceId === "skip"))
  ) {
    const declinedBlock = topFrame.effectBlock;
    let declined = withdrawUnactivatedTrashMain(popFrame(state), topFrame);
    if (declinedBlock.flags?.lock_on_decline) {
      declined = markOncePerTurnUsed(declined, declinedBlock.id, sourceCardInstanceId);
    }
    return abandonedResume(services.reportTriggers(
      declined,
      topFrame.pendingTriggers,
      cardDb,
      [],
      topFrame.triggerOrderingGroup,
    ));
  }
  const cost = topFrame.costs[topFrame.currentCostIndex];
  // Reader-first identity-plan choices use the existing cost frame. The
  // encoded choice must be bound to that frame, then follows the same exact
  // amount, ownership and transaction/eligibility checks as SELECT_TARGET.
  if (action.type === "PLAYER_CHOICE" && (cost.type === "DON_MINUS" || cost.type === "VARIABLE_DON_RETURN")) {
    const ids = topFrame.validTargets.includes(action.choiceId) ? decodeDonReturnIds(action.choiceId) : null;
    if (!ids) return { kind: "waiting", state, events: [], resolved: false };
    action = { type: "SELECT_TARGET", selectedInstanceIds: ids };
  }

  const baselineState = state;
  const transactionBaseline = captureCostTransactionState(baselineState);
  const workingState = enterCostTransactionState(baselineState, topFrame);
  if (!workingState)
    return { kind: "waiting", state, events: [], resolved: false };
  const updateCostOwner = (candidate: GameState, partial: Partial<EffectStackFrame>): GameState =>
    hasNativeCostSemantics(candidate)
      ? updateFrameById(candidate, topFrame.id, frame => ({ ...frame, ...partial }))
      : updateTopFrame(candidate, partial);
  const suspendCurrentFrame = (
    stateWithFrame: GameState,
    stagedEvents: PendingEvent[],
    pendingPrompt: NonNullable<HandlerResult["pendingPrompt"]>,
    stagedState: GameState = stateWithFrame,
    offer?: ReplacementOffer,
    committedReplacement = false,
    replacementSuspension = false,
  ): HandlerResult => {
    const withTransaction = updateCostOwner(stateWithFrame, {
      accumulatedEvents: [...stagedEvents],
      costTransactionState: captureCostTransactionState(stagedState),
    });
    // OPT-963: an optional cost-exit replacement offer gets its REPLACEMENT
    // frame on top of this cost frame once the frame's bookkeeping is done.
    // Accepted mandatory substitutes already execute on the root baseline.
    // Their prefix and use marker are committed; staged payment stays on COST.
    const offered = materializeReplacementOffer(
      (hasNativeCostSemantics(withTransaction) && committedReplacement) || (replacementSuspension && retainsReplacedCostPrefix(withTransaction)) ? withTransaction : applyCostTransactionState(withTransaction, transactionBaseline),
      pendingPrompt,
      offer,
    );
    if (hasNativeCostSemantics(offered.state) && topFrame.costExpectedRoot) {
      offered.state = updateCostOwner(offered.state, {
        costExpectedRoot: captureCostExpectedRoot(offered.state),
      });
    }
    return { kind: "waiting",
      state: offered.state,
      events: [],
      resolved: false,
      pendingPrompt: offered.pendingPrompt,
    };
  };

  // Reconstruct accumulated cost refs from the frame
  const accumulatedCostRefs = new Map<string, EffectResult>(
    topFrame.costResultRefs
  );

  if (
    action.type === "PLAYER_CHOICE" &&
    action.choiceId === "skip" &&
    (cost.type === "REST_DON" || cost.type === "DON_REST") &&
    cost.amount === "ANY_NUMBER"
  ) {
    return abandonedResume(services.reportTriggers(
      withdrawUnactivatedTrashMain(popFrame(baselineState), topFrame),
      topFrame.pendingTriggers,
      cardDb,
      eventsForCostAbandon(topFrame),
    ));
  }

  if (
    action.type === "PLAYER_CHOICE" &&
    action.choiceId === "__PAY_FIXED_COST__"
  ) {
    let nextState = popFrame(workingState);
    const events: PendingEvent[] = [...topFrame.accumulatedEvents];
    const paid = payCosts(
      nextState,
      [cost],
      controller,
      cardDb,
      sourceCardInstanceId
    );
    if (!paid) {
      return abandonedResume(services.reportTriggers(
        withdrawUnactivatedTrashMain(popFrame(baselineState), topFrame),
        topFrame.pendingTriggers,
        cardDb,
        eventsForCostAbandon(topFrame),
      ));
    }
    nextState = paid.state;
    events.push(...paid.events);
    if (paid.replaced) {
      return finishReplacedLifeCost(
        nextState,
        events,
        topFrame.effectBlock,
        sourceCardInstanceId,
        controller,
        topFrame.pendingTriggers,
        cardDb,
        services,
        new Map(topFrame.resultRefs),
        topFrame.triggerOrderingGroup,
      );
    }
    mergeCostRefs(accumulatedCostRefs, paid.costResult);
    const nextCostIndex = topFrame.currentCostIndex + 1;
    if (nextCostIndex < topFrame.costs.length) {
      const remaining = payCostsWithSelection(
        nextState,
        topFrame.costs,
        nextCostIndex,
        controller,
        cardDb,
        sourceCardInstanceId,
        topFrame.effectBlock,
        services,
        topFrame.effectDescription,
        transactionBaseline,
        events,
      );
      if (remaining.replaced) {
        return finishReplacedLifeCost(
          remaining.state,
          remaining.events,
          topFrame.effectBlock,
          sourceCardInstanceId,
          controller,
          topFrame.pendingTriggers,
          cardDb,
          services,
          new Map(topFrame.resultRefs),
          topFrame.triggerOrderingGroup,
        );
      }

      if (remaining.cannotPay) {
        return abandonedResume(services.reportTriggers(
          withdrawUnactivatedTrashMain(remaining.state, topFrame),
          topFrame.pendingTriggers,
          cardDb,
          eventsForCostAbandon(topFrame),
        ));
      }
      nextState = remaining.state;
      events.push(...remaining.events);
      if (remaining.pendingPrompt) {
        return { kind: "waiting",
          state: nextState,
          events: remaining.events,
          resolved: false,
          pendingPrompt: remaining.pendingPrompt,
        };
      }
      events.length = 0;
      events.push(...remaining.events);
      mergeCostRefs(accumulatedCostRefs, remaining.costResult);
    }
    return finishCostsAndRunActions(
      nextState,
      events,
      topFrame,
      accumulatedCostRefs,
      controller,
      sourceCardInstanceId,
      cardDb,
      services
    );
  }

  // CHOOSE_ONE_COST — player chose which option to pay; replace slot and re-enter.
  if (action.type === "PLAYER_CHOICE" && cost.type === "CHOOSE_ONE_COST") {
    const options = cost.options ?? [];
    const choiceIdx = Number(action.choiceId);
    const chosen = options[choiceIdx];
    if (!chosen) {
      return { kind: "waiting", state, events: [], resolved: false };
    }

    const replacedCosts = [...topFrame.costs];
    replacedCosts[topFrame.currentCostIndex] = chosen;

    return resumeAfterBranchPick(
      workingState,
      transactionBaseline,
      topFrame,
      replacedCosts,
      controller,
      sourceCardInstanceId,
      accumulatedCostRefs,
      cardDb,
      services
    );
  }

  // OPT-372: PLACE_FROM_TRASH_TO_DECK with position TOP_OR_BOTTOM — the
  // player picked a destination. Pin it on the cost and re-enter the payment
  // flow (mirrors the CHOOSE_ONE_COST slot replacement); the select/arrange
  // stages then run with a concrete position.
  if (
    action.type === "PLAYER_CHOICE" &&
    cost.type === "PLACE_FROM_TRASH_TO_DECK" &&
    cost.position === "TOP_OR_BOTTOM"
  ) {
    // Only the two emitted ids are valid — a stale/malformed choiceId must
    // leave the prompt unresolved, not default to TOP.
    if (action.choiceId !== "0" && action.choiceId !== "1") {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const position = action.choiceId === "1" ? "BOTTOM" : "TOP";
    const replacedCosts = [...topFrame.costs];
    replacedCosts[topFrame.currentCostIndex] = { ...cost, position };

    return resumeAfterBranchPick(
      workingState,
      transactionBaseline,
      topFrame,
      replacedCosts,
      controller,
      sourceCardInstanceId,
      accumulatedCostRefs,
      cardDb,
      services
    );
  }

  // CHOICE — player chose a branch; splice that branch's costs in and re-enter.
  if (action.type === "PLAYER_CHOICE" && cost.type === "CHOICE") {
    const choiceCost = cost as ChoiceCost;
    const branchIdx = Number(action.choiceId);
    const branch = choiceCost.options[branchIdx];
    if (!branch) {
      return { kind: "waiting", state, events: [], resolved: false };
    }

    const replacedCosts = [...topFrame.costs];
    replacedCosts.splice(topFrame.currentCostIndex, 1, ...branch);

    return resumeAfterBranchPick(
      workingState,
      transactionBaseline,
      topFrame,
      replacedCosts,
      controller,
      sourceCardInstanceId,
      accumulatedCostRefs,
      cardDb,
      services
    );
  }

  // ── LIFE_TO_HAND / generic SELECT_TARGET cost payment ────────────────────
  const events: PendingEvent[] = [...topFrame.accumulatedEvents];
  let nextState = workingState;

  if (cost.type === "PLAY_NAMED_CARD_FROM_HAND") {
    const reject = (): HandlerResult => ({ kind: "waiting", state, events: [], resolved: false, rejected: true });
    if (action.type !== "SELECT_TARGET" || action.selectedInstanceIds?.length !== 1) return reject();
    const selected = action.selectedInstanceIds[0];
    if (!topFrame.validTargets.includes(selected)) return reject();
    const handId = topFrame.namedPlayCostTargetId ?? selected;
    // Check both the live and staged states: persistence must not resurrect
    // a hand identity that disappeared or became prohibited after the offer.
    if (!namedPlayCandidates(baselineState, cost, controller, cardDb).includes(handId) ||
        !namedPlayCandidates(nextState, cost, controller, cardDb).includes(handId)) return reject();
    if (topFrame.namedPlayCostTargetId) {
      if (!baselineState.players[controller].characters.some(card => card?.instanceId === selected) ||
          !nextState.players[controller].characters.some(card => card?.instanceId === selected)) return reject();
      // Rule 3-7-6-1-1: this is rule processing, so no replacement check.
      const trashed = trashCharacter(nextState, selected, controller, "rule");
      if (!trashed) return reject();
      nextState = trashed.state;
      events.push(...trashed.events);
    } else if (!nextState.players[controller].characters.includes(null)) {
      const cards = nextState.players[controller].characters.filter(card => card !== null);
      const validTargets = cards.map(card => card.instanceId);
      const handCard = nextState.players[controller].hand.find(card => card.instanceId === handId)!;
      // The intended card is public before rule-trash selection (3-7-6-1).
      // Revelation is committed information, while zone payment remains staged.
      const revealed: PendingEvent[] = [{ type: "CARDS_REVEALED", playerIndex: controller,
        payload: { cards: [{ instanceId: handId, cardId: handCard.cardId }], source: "HAND", visibility: "BOTH" } }];
      nextState = publishCommittedEvents(nextState, revealed);
      events.push(...revealed);
      nextState = updateTopFrame(nextState, { namedPlayCostTargetId: handId, validTargets });
      return suspendCurrentFrame(nextState, events, {
        options: {
          promptType: "SELECT_TARGET", cards, validTargets, countMin: 1, countMax: 1,
          effectDescription: "Character area is full. Choose one of your Characters to trash (rule 3-7-6-1).",
          instruction: "Trash 1 of your Characters.", ctaLabel: "Confirm",
        },
        respondingPlayer: controller, resumeContext: topFrame.id,
      });
    }
    const paid = payNamedPlay(nextState, cost, handId, controller, cardDb);
    if (!paid) return reject();
    nextState = paid.state;
    events.push(...paid.events);
  } else if (
    action.type === "PLAYER_CHOICE" &&
    (cost.type === "REST_DON" || cost.type === "DON_REST") &&
    cost.amount === "ANY_NUMBER"
  ) {
    if (!topFrame.validTargets.includes(action.choiceId)) {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const amount = Number(action.choiceId.replace("don-rest:", ""));
    if (!Number.isInteger(amount) || amount <= 0) {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const paid = payCosts(
      nextState,
      [{ ...cost, amount }],
      controller,
      cardDb,
      sourceCardInstanceId
    );
    if (!paid) {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    nextState = paid.state;
    events.push(...paid.events);
    mergeCostRefs(accumulatedCostRefs, paid.costResult);
  // LIFE_TO_HAND / TRASH_FROM_LIFE with TOP_OR_BOTTOM — player chose a position
  } else if (
    action.type === "PLAYER_CHOICE" &&
    (cost.type === "LIFE_TO_HAND" || cost.type === "TRASH_FROM_LIFE")
  ) {
    if (action.choiceId !== "0" && action.choiceId !== "1") {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const position = action.choiceId === "1" ? "BOTTOM" : "TOP";
    const paid = payCosts(
      nextState, [{ ...cost, position }], controller, cardDb, sourceCardInstanceId
    );
    if (!paid) {
      return abandonedResume(services.reportTriggers(
        withdrawUnactivatedTrashMain(popFrame(baselineState), topFrame),
        topFrame.pendingTriggers,
        cardDb,
        eventsForCostAbandon(topFrame)
      ));
    }
    nextState = paid.state;
    events.push(...paid.events);
    mergeCostRefs(accumulatedCostRefs, paid.costResult);
    if (paid.replaced) {
      return finishReplacedLifeCost(
        popFrame(nextState),
        events,
        topFrame.effectBlock,
        sourceCardInstanceId,
        controller,
        topFrame.pendingTriggers,
        cardDb,
        services,
        new Map(topFrame.resultRefs),
        topFrame.triggerOrderingGroup,
      );
    }
  } else if (
    action.type === "SELECT_TARGET" &&
    cost.type === "PLACE_FROM_TRASH_TO_DECK"
  ) {
    // OPT-371: the player chose WHICH trash cards to place. For multi-card
    // costs (unless the block shuffles afterward) chain an arrange prompt so
    // the player also sets the ORDER — the frame stays on the stack and the
    // ARRANGE_TOP_CARDS response below finishes the payment.
    if (topFrame.costArrangeStage) {
      // Awaiting an arrange response — a select packet here could bypass
      // the ordering step. Ignore it.
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const valid = new Set(topFrame.validTargets ?? []);
    const amount =
      typeof (cost as SimpleCost).amount === "number"
        ? ((cost as SimpleCost).amount as number)
        : 1;
    const selected = [...new Set(action.selectedInstanceIds ?? [])].filter(
      (id) => valid.has(id)
    );
    if (selected.length !== amount) {
      return { kind: "waiting", state, events: [], resolved: false };
    }

    const needsArrange = amount > 1 && !blockShufflesDeck(topFrame.effectBlock);
    if (needsArrange) {
      nextState = updateTopFrame(nextState, {
        validTargets: selected,
        costArrangeStage: true,
      });
      return suspendCurrentFrame(
        nextState,
        events,
        buildTrashToDeckArrangePrompt(
          nextState,
          selected,
          controller,
          topFrame.id,
          (cost as SimpleCost).position === "TOP" ? "TOP" : "BOTTOM"
        ),
      );
    }

    const appliedTrash = applyCostSelection(
      nextState,
      cost,
      selected,
      controller, cardDb);
    nextState = appliedTrash.state;
    events.push(...appliedTrash.events);
    const existing = accumulatedCostRefs.get("__cost_cards_placed_to_deck") ?? {
      targetInstanceIds: [],
      count: 0,
    };
    accumulatedCostRefs.set("__cost_cards_placed_to_deck", {
      targetInstanceIds: existing.targetInstanceIds,
      count: existing.count + selected.length,
    });
  } else if (
    action.type === "SELECT_TARGET" &&
    (cost.type === "PLACE_SELF_AND_TRASH_TO_DECK" ||
      cost.type === "PLACE_SELF_AND_HAND_TO_DECK")
  ) {
    // OPT-431/OPT-430: the player chose WHICH trash cards join the source
    // Character. The self half is fixed — selections are validated against
    // the trash-only validTargets, so the source can never be substituted.
    // Unless the block shuffles afterward, chain an arrange prompt covering
    // the WHOLE group (self + trash) per Comprehensive Rule 3-1-7.
    if (topFrame.costArrangeStage) {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const valid = new Set(topFrame.validTargets ?? []);
    const amount =
      typeof (cost as SimpleCost).amount === "number"
        ? ((cost as SimpleCost).amount as number)
        : 1;
    const selected = [...new Set(action.selectedInstanceIds ?? [])].filter(
      (id) => valid.has(id)
    );
    if (selected.length !== amount) {
      return { kind: "waiting", state, events: [], resolved: false };
    }

    const group = [sourceCardInstanceId, ...selected];
    if (!blockShufflesDeck(topFrame.effectBlock)) {
      nextState = updateTopFrame(nextState, {
        validTargets: group,
        costArrangeStage: true,
      });
      return suspendCurrentFrame(
        nextState,
        events,
        buildTrashToDeckArrangePrompt(
          nextState,
          group,
          controller,
          topFrame.id,
          (cost as SimpleCost).position === "TOP" ? "TOP" : "BOTTOM"
        ),
      );
    }

    if (!topFrame.costReplacementChecked) {
      const replay = hasNativeCostSemantics(nextState)
        ? canonicalCostReplacementReplay(topFrame, { type: "SELECT_TARGET", selectedInstanceIds: selected }) : null;
      const stagedBeforeReplacement = nextState;
      const replacement = checkReplacementForRemoval(
        retainsReplacedCostPrefix(nextState) ? nextState : applyCostTransactionState(nextState, transactionBaseline),
        sourceCardInstanceId,
        controller,
        cardDb,
        services
      );
      events.push(...replacement.events);
      nextState = replacement.state;
      if (replacement.pendingPrompt) {
        nextState = updateCostOwner(nextState, {
          costReplacementAction: replay ?? {
            type: "SELECT_TARGET",
            selectedInstanceIds: selected,
          },
          costReplacementChecked: true,
          ...(hasNativeCostSemantics(nextState) && replacement.replaced ? { costReplacementResolution: "REPLACED" as const } : {}),
        });
        return suspendCurrentFrame(
          nextState,
          events,
          replacement.pendingPrompt,
          stagedBeforeReplacement,
          replacement.offer,
          replacement.replaced,
          true,
        );
      }
      if (replacement.replaced)
        return abortReplacedCost(
          nextState,
          topFrame,
          replacement.events,
          cardDb,
          services,
        );
      nextState = stagedBeforeReplacement;
    }

    const appliedGroup = applyCostSelection(nextState, cost, group, controller, cardDb);
    nextState = appliedGroup.state;
    events.push(...appliedGroup.events);
    const existing = accumulatedCostRefs.get("__cost_cards_placed_to_deck") ?? {
      targetInstanceIds: [],
      count: 0,
    };
    accumulatedCostRefs.set("__cost_cards_placed_to_deck", {
      targetInstanceIds: existing.targetInstanceIds,
      count: existing.count + group.length,
    });
  } else if (
    action.type === "ARRANGE_TOP_CARDS" &&
    (cost.type === "PLACE_SELF_AND_TRASH_TO_DECK" ||
      cost.type === "PLACE_SELF_AND_HAND_TO_DECK")
  ) {
    // Arranged order arrives top→bottom for the whole self+trash group.
    // Only cards staged at the select step (frame.validTargets) count; any
    // missing from the response are appended so the cost still pays in full.
    if (!topFrame.costArrangeStage) {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const valid = topFrame.validTargets ?? [];
    const validSet = new Set(valid);
    const ordered = [
      ...new Set(
        (action.orderedInstanceIds ?? []).filter((id) => validSet.has(id))
      ),
    ];
    const seen = new Set(ordered);
    for (const id of valid) {
      if (!seen.has(id)) ordered.push(id);
    }

    if (!topFrame.costReplacementChecked) {
      const replay = hasNativeCostSemantics(nextState)
        ? canonicalCostReplacementReplay(topFrame, { type: "ARRANGE_TOP_CARDS", keptCardInstanceId: "", orderedInstanceIds: ordered, destination: (cost as SimpleCost).position === "TOP" ? "top" : "bottom" }) : null;
      const stagedBeforeReplacement = nextState;
      const replacement = checkReplacementForRemoval(
        retainsReplacedCostPrefix(nextState) ? nextState : applyCostTransactionState(nextState, transactionBaseline),
        sourceCardInstanceId,
        controller,
        cardDb,
        services
      );
      events.push(...replacement.events);
      nextState = replacement.state;
      if (replacement.pendingPrompt) {
        nextState = updateCostOwner(nextState, {
          costReplacementAction: replay ?? {
            type: "ARRANGE_TOP_CARDS",
            keptCardInstanceId: "",
            orderedInstanceIds: action.orderedInstanceIds,
            destination: action.destination,
          },
          costReplacementChecked: true,
          ...(hasNativeCostSemantics(nextState) && replacement.replaced ? { costReplacementResolution: "REPLACED" as const } : {}),
        });
        return suspendCurrentFrame(
          nextState,
          events,
          replacement.pendingPrompt,
          stagedBeforeReplacement,
          replacement.offer,
          replacement.replaced,
          true,
        );
      }
      if (replacement.replaced)
        return abortReplacedCost(
          nextState,
          topFrame,
          replacement.events,
          cardDb,
          services,
        );
      nextState = stagedBeforeReplacement;
    }

    const appliedOrdered = applyCostSelection(
      nextState,
      cost,
      ordered,
      controller, cardDb);
    nextState = appliedOrdered.state;
    events.push(...appliedOrdered.events);
    const existing = accumulatedCostRefs.get("__cost_cards_placed_to_deck") ?? {
      targetInstanceIds: [],
      count: 0,
    };
    accumulatedCostRefs.set("__cost_cards_placed_to_deck", {
      targetInstanceIds: existing.targetInstanceIds,
      count: existing.count + ordered.length,
    });
  } else if (
    action.type === "ARRANGE_TOP_CARDS" &&
    cost.type === "PLACE_FROM_TRASH_TO_DECK"
  ) {
    // OPT-371: arranged order arrives top→bottom of the placed group. Only
    // the cards picked in the selection step (frame.validTargets) count; any
    // of them missing from the response are appended so the cost still pays
    // in full.
    if (!topFrame.costArrangeStage) {
      // Still on the select stage — validTargets holds every candidate, so
      // accepting an arrange packet here would move them all. Ignore it.
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const valid = topFrame.validTargets ?? [];
    const validSet = new Set(valid);
    const ordered = [
      ...new Set(
        (action.orderedInstanceIds ?? []).filter((id) => validSet.has(id))
      ),
    ];
    const seen = new Set(ordered);
    for (const id of valid) {
      if (!seen.has(id)) ordered.push(id);
    }

    const appliedOrdered = applyCostSelection(
      nextState,
      cost,
      ordered,
      controller, cardDb);
    nextState = appliedOrdered.state;
    events.push(...appliedOrdered.events);
    const existing = accumulatedCostRefs.get("__cost_cards_placed_to_deck") ?? {
      targetInstanceIds: [],
      count: 0,
    };
    accumulatedCostRefs.set("__cost_cards_placed_to_deck", {
      targetInstanceIds: existing.targetInstanceIds,
      count: existing.count + ordered.length,
    });
  } else if (cost.type === "ADD_OWN_CHARACTER_TO_LIFE" && isOpponentLifePlacement(cost)) {
    // OPT-828: OP09-101 — the payer chooses 1 of the opponent's Characters,
    // then (for TOP_OR_BOTTOM) the end of the opponent's Life it goes to.
    // Both replies are validated against the frame's offer AND against the
    // LIVE and staged payment states (as the named-play / GIVE_DON branches
    // do), so a stale, replayed or diverged reply can never move a Character
    // that left the field, stopped matching, or became protected.
    const reject = (): HandlerResult => ({ kind: "waiting", state, events: [], resolved: false });
    const eligibleIn = (candidateState: GameState, ids: string[]): boolean => {
      const candidates = computeCostTargets(candidateState, cost, controller, cardDb, sourceCardInstanceId);
      return ids.every((id) => candidates.includes(id));
    };
    const amount = costSelectionCount(cost);
    const destinationStage = topFrame.validTargets.some(isLifeDestinationChoiceId);
    let placedIds: string[];
    let position: "TOP" | "BOTTOM";
    if (action.type === "SELECT_TARGET") {
      if (destinationStage) return reject();
      const selected = [...new Set(action.selectedInstanceIds ?? [])];
      if (
        selected.length !== amount ||
        !selected.every((id) => topFrame.validTargets.includes(id)) ||
        !eligibleIn(baselineState, selected) ||
        !eligibleIn(nextState, selected)
      ) {
        return reject();
      }
      if (cost.position === "TOP_OR_BOTTOM") {
        // Bind the destination choices to the chosen identities (the
        // OPT-821 field-to-Life pattern). Nothing moves until the end is
        // chosen; the staged frame survives session restore.
        const choices = (["TOP", "BOTTOM"] as const).map((end) => ({
          id: lifeDestinationChoiceId(selected, end),
          label: end === "TOP" ? "Top" : "Bottom",
        }));
        nextState = updateTopFrame(nextState, { validTargets: choices.map((choice) => choice.id) });
        return suspendCurrentFrame(nextState, events, {
          options: {
            promptType: "PLAYER_CHOICE",
            effectDescription: "Choose the top or bottom of your opponent's Life cards to place the Character",
            choices,
          },
          respondingPlayer: controller,
          resumeContext: topFrame.id,
        });
      }
      placedIds = selected;
      position = cost.position === "BOTTOM" ? "BOTTOM" : "TOP";
    } else if (action.type === "PLAYER_CHOICE") {
      const parsed = destinationStage && topFrame.validTargets.includes(action.choiceId)
        ? parseLifeDestinationChoiceId(action.choiceId)
        : null;
      if (
        !parsed ||
        parsed.ids.length !== amount ||
        !eligibleIn(baselineState, parsed.ids) ||
        !eligibleIn(nextState, parsed.ids)
      ) {
        return reject();
      }
      placedIds = parsed.ids;
      position = parsed.position;
    } else {
      return reject();
    }

    if (!topFrame.costReplacementChecked) {
      // Placing the Character is an effect-caused removal; a replacement means
      // the printed cost was not paid (rules 8-3-1-3-1 / 8-3-1-7).
      const replay = hasNativeCostSemantics(nextState)
        ? canonicalCostReplacementReplay(topFrame, cost.position === "TOP_OR_BOTTOM" ? { ...action, type: "PLAYER_CHOICE", choiceId: lifeDestinationChoiceId(placedIds, position) } : { type: "SELECT_TARGET", selectedInstanceIds: placedIds }) : null;
      const stagedBeforeReplacement = nextState;
      const replacement = checkReplacementForRemoval(
        retainsReplacedCostPrefix(nextState) ? nextState : applyCostTransactionState(nextState, transactionBaseline),
        placedIds[0],
        controller,
        cardDb,
        services
      );
      events.push(...replacement.events);
      nextState = replacement.state;
      if (replacement.pendingPrompt) {
        nextState = updateCostOwner(nextState, {
          costReplacementAction: replay ?? action,
          costReplacementChecked: true,
          ...(hasNativeCostSemantics(nextState) && replacement.replaced ? { costReplacementResolution: "REPLACED" as const } : {}),
        });
        return suspendCurrentFrame(nextState, events, replacement.pendingPrompt, stagedBeforeReplacement, replacement.offer, replacement.replaced, true);
      }
      if (replacement.replaced) {
        return abortReplacedCost(nextState, topFrame, replacement.events, cardDb, services);
      }
      nextState = stagedBeforeReplacement;
    }

    const placed = applyCostSelection(
      nextState,
      { ...cost, position },
      placedIds,
      controller,
      cardDb,
      sourceCardInstanceId,
    );
    if (placed.events.length !== amount) return reject();
    nextState = placed.state;
    events.push(...placed.events);
  } else if (action.type === "SELECT_TARGET" && cost.type === "GIVE_OPPONENT_DON_TO_OPPONENT") {
    // OPT-868: OP15-003/017/023 — the payer chose 1 of the opponent's
    // Characters, then (only when the opponent's rested DON!! differ in the
    // effects applied to them) which rested DON!! to give it. Every reply is
    // validated against the frame's offer AND the live and staged payment
    // states, so a stale, replayed or diverged reply can never give a DON!!
    // that became active or left the cost area, or a departed Character.
    const reject = (): HandlerResult => ({ kind: "waiting", state, events: [], resolved: false });
    const selected = [...new Set(action.selectedInstanceIds ?? [])];
    //
    // OPT-931: as for the GIVE_DON cost below, the live check reads the board
    // with prohibitions cleared and CANNOT_ATTACH_DON coverage is read once,
    // in the reconciled staged payment view (rule 8-3-1-1).
    const recipientEligibleIn = (candidateState: GameState, id: string): boolean =>
      computeCostTargets(candidateState, cost, controller, cardDb, sourceCardInstanceId).includes(id);
    const recipientEligible = (id: string): boolean =>
      recipientEligibleIn({ ...baselineState, prohibitions: [] }, id) &&
      recipientEligibleIn(stagedProhibitionView(baselineState, nextState, topFrame.costExpectedRoot), id);
    const donEligibleIn = (candidateState: GameState, id: string): boolean =>
      opponentRestedCostDon(candidateState, controller).some((don) => don.instanceId === id);
    const marker = topFrame.validTargets.find((id) => id.startsWith(OPPONENT_DON_RECIPIENT_PREFIX));
    let payment: string[];
    if (!marker) {
      const recipient = selected.length === 1 ? selected[0] : undefined;
      if (
        !recipient ||
        !topFrame.validTargets.includes(recipient) ||
        !recipientEligible(recipient)
      ) {
        return reject();
      }
      // The DON!! is always bound explicitly: only a DON!! eligible in BOTH
      // the live and the staged payment state may pay (a diverged staged
      // transaction never gives a DON!! that is no longer rested live).
      const candidates = opponentRestedCostDon(nextState, controller)
        .filter((don) => donEligibleIn(baselineState, don.instanceId));
      const donIds = candidates.map((don) => don.instanceId);
      if (donIds.length === 0) return reject();
      // Distinguishable in either state (e.g. a live hold the staged
      // snapshot predates) → the payer picks explicitly.
      if (
        donIdentityChoiceMatters(nextState, candidates) ||
        donIdentityChoiceMatters(baselineState, candidates)
      ) {
        nextState = updateTopFrame(nextState, {
          validTargets: [`${OPPONENT_DON_RECIPIENT_PREFIX}${recipient}`, ...donIds],
        });
        return suspendCurrentFrame(nextState, events, {
          options: {
            promptType: "SELECT_TARGET",
            validTargets: donIds,
            countMin: 1,
            countMax: 1,
            effectDescription: "Choose 1 of your opponent's rested DON!! cards to give as cost",
            ctaLabel: getCostCtaLabel(cost),
            cards: [],
          },
          respondingPlayer: controller,
          resumeContext: topFrame.id,
        });
      }
      payment = [recipient, donIds[0]];
    } else {
      const recipient = marker.slice(OPPONENT_DON_RECIPIENT_PREFIX.length);
      const donId = selected.length === 1 ? selected[0] : undefined;
      if (
        !donId ||
        donId === marker ||
        !topFrame.validTargets.includes(donId) ||
        !donEligibleIn(baselineState, donId) ||
        !donEligibleIn(nextState, donId) ||
        !recipientEligible(recipient)
      ) {
        return reject();
      }
      payment = [recipient, donId];
    }
    const appliedGive = applyCostSelection(nextState, cost, payment, controller, cardDb, sourceCardInstanceId);
    if (appliedGive.events.length === 0) return reject();
    nextState = appliedGive.state;
    events.push(...appliedGive.events);
  } else if (action.type === "SELECT_TARGET" && cost.type === "GIVE_DON") {
    // OPT-824: the player chose the single recipient of the given DON!!.
    // Accept exactly one offered card that is still an eligible recipient
    // (which also requires `amount` active DON!!) in BOTH the live state and
    // the staged payment state — mirroring the named-play branch above — so
    // a stale, replayed or diverged response can never resurrect a departed
    // recipient, spend unavailable DON!!, or pay partially or twice.
    //
    // OPT-869: the one recipient predicate runs twice with an explicit split.
    // The LIVE check guards identity, presence, target match and DON!!
    // availability only, so it reads the live board with prohibitions
    // cleared: the live state is pre-cost, and a prohibition that an earlier
    // staged cost ended (e.g. trashing an aura's source) must not veto a
    // legal payment (rule 8-3-1-1). Prohibition coverage is read once, in
    // the staged payment state, where `stagedProhibitionView` also carries
    // in any prohibition that appeared only in the live state after the offer.
    const selected = [...new Set(action.selectedInstanceIds ?? [])];
    const recipient = selected.length === 1 ? selected[0] : undefined;
    const eligibleIn = (candidateState: GameState): boolean =>
      computeCostTargets(candidateState, cost, controller, cardDb, sourceCardInstanceId).includes(recipient!);
    if (
      !recipient ||
      !topFrame.validTargets.includes(recipient) ||
      !eligibleIn({ ...baselineState, prohibitions: [] }) ||
      !eligibleIn(stagedProhibitionView(baselineState, nextState, topFrame.costExpectedRoot))
    ) {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    const appliedGive = applyCostSelection(nextState, cost, [recipient], controller, cardDb, sourceCardInstanceId);
    if (appliedGive.events.length === 0) {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    nextState = appliedGive.state;
    events.push(...appliedGive.events);
    const existing = accumulatedCostRefs.get(COST_DON_GIVEN_REF) ?? {
      targetInstanceIds: [],
      count: 0,
    };
    accumulatedCostRefs.set(COST_DON_GIVEN_REF, {
      targetInstanceIds: [...existing.targetInstanceIds, recipient],
      count: existing.count + (typeof cost.amount === "number" ? cost.amount : 1),
    });
  } else if (action.type === "SELECT_TARGET") {
    // OPT-455 review: this generic branch used to trust the client's
    // selection wholesale — an empty or out-of-offer set "paid" the cost
    // without moving anything (the frame popped and the action chain ran),
    // and a non-offered card could be substituted as payment. Enforce
    // exactly what the prompt offered, mirroring the PLACE_FROM_TRASH /
    // PLACE_SELF_AND_TRASH branches above: membership in the frame's
    // validTargets, deduped, exact prompt count (countMin === countMax ===
    // amount in the generic cost prompt).
    const valid = new Set(topFrame.validTargets ?? []);
    const amount = cost.type === "VARIABLE_DON_RETURN" && cost.amount === undefined
      ? (action.selectedInstanceIds ?? []).length
      : typeof (cost as SimpleCost).amount === "number"
        ? ((cost as SimpleCost).amount as number)
        : 1;
    const selected = [...new Set(action.selectedInstanceIds ?? [])].filter(
      (id) => valid.has(id)
    );
    if (selected.length !== amount) {
      return { kind: "waiting", state, events: [], resolved: false };
    }
    // Evidence-bearing frames validated the whole published root before overlay;
    // payment legality belongs to staged state. Older frames retain the
    // conservative dual-eligibility guard without inventing historical evidence.
    if (cost.type === "DON_MINUS" || cost.type === "VARIABLE_DON_RETURN") {
      const live = topFrame.costExpectedRoot ? null : new Set(computeCostTargets(baselineState, cost, controller, cardDb, sourceCardInstanceId));
      const staged = new Set(computeCostTargets(nextState, cost, controller, cardDb, sourceCardInstanceId));
      if (amount < 1 || (action.selectedInstanceIds ?? []).length !== amount || selected.some(id => (live !== null && !live.has(id)) || !staged.has(id))) {
        return { kind: "waiting", state, events: [], resolved: false };
      }
    }
    const selectedStage = state.players[controller].stage?.instanceId === selected[0];
    const selectedCardLeavesField = cost.type !== "TRASH_NAMED_CARD_FROM_HAND_OR_STAGE" || selectedStage;
    // Rule 1-3-2-2: zero repetitions perform no removal. There is no target
    // for a replacement scan or canonical replay; keep the closed reader grammar.
    const zeroFieldPayment = hasNativeCostSemantics(nextState) && amount === 0 && selected.length === 0;
    if (FIELD_EXIT_COSTS.has(cost.type) && selectedCardLeavesField && !zeroFieldPayment && !topFrame.costReplacementChecked) {
      // Cost exits are still effect-caused removal events, but a replacement
      // means the printed payment did not occur (Rules 8-3-1-3-1/8-3-1-7).
      // Park the already-validated selection on the existing cost frame.
      const replay = hasNativeCostSemantics(nextState)
        ? canonicalCostReplacementReplay(topFrame, { type: "SELECT_TARGET", selectedInstanceIds: selected }) : null;
      const stagedBeforeReplacement = nextState;
      const replacementInput = retainsReplacedCostPrefix(nextState)
        ? nextState
        : applyCostTransactionState(nextState, transactionBaseline);
      let replacement =
        cost.type === "KO_OWN_CHARACTER"
          ? checkReplacementForKO(
              replacementInput,
              selected[0],
              "effect",
              controller,
              cardDb,
              services
            )
          : checkReplacementForRemoval(
              replacementInput,
              selected[0],
              controller,
              cardDb,
              services
            );
      // K.O. is also a general removal/leave-field event. Only advance to
      // that family when a K.O.-specific replacement did not intercept.
      if (
        cost.type === "KO_OWN_CHARACTER" &&
        !replacement.replaced &&
        !replacement.pendingPrompt
      ) {
        replacement = checkReplacementForRemoval(
          replacement.state,
          selected[0],
          controller,
          cardDb,
          services
        );
      }
      events.push(...replacement.events);
      nextState = replacement.state;
      if (replacement.pendingPrompt) {
        nextState = updateCostOwner(nextState, {
          costReplacementAction: replay ?? {
            type: "SELECT_TARGET",
            selectedInstanceIds: selected,
          },
          costReplacementChecked: true,
          ...(hasNativeCostSemantics(nextState) && replacement.replaced ? { costReplacementResolution: "REPLACED" as const } : {}),
        });
        return suspendCurrentFrame(
          nextState,
          events,
          replacement.pendingPrompt,
          stagedBeforeReplacement,
          replacement.offer,
          replacement.replaced,
          true,
        );
      }
      if (replacement.replaced) {
        return abortReplacedCost(
          nextState,
          topFrame,
          replacement.events,
          cardDb,
          services,
        );
      }
      nextState = stagedBeforeReplacement;
    }
    const appliedSelected = applyCostSelection(
      nextState,
      cost,
      selected,
      controller, cardDb);
    nextState = appliedSelected.state;
    events.push(...appliedSelected.events);

    // OPT-224: a REST_CARDS / REST_NAMED_CARD cost publishes CHARACTER_BECOMES_RESTED
    // (via CARD_STATE_CHANGED) for each character transitioned ACTIVE → RESTED. Valid
    // cost targets are guaranteed active by computeCostValidTargets.
    if (cost.type === "REST_CARDS" || cost.type === "REST_NAMED_CARD") {
      // OPT-1105: DON!! rested by an include_don pick are not Characters and
      // publish no state change, like a REST_DON cost.
      const restedDon = new Set(state.players[controller].donCostArea.map((d) => d.instanceId));
      for (const id of selected) {
        if (restedDon.has(id)) continue;
        events.push({
          type: "CARD_STATE_CHANGED",
          playerIndex: controller,
          payload: {
            targetInstanceId: id,
            newState: "RESTED",
            cause: "EFFECT_COST",
            causingController: controller,
            causingSource: effectSourceIdentity(
              state,
              sourceCardInstanceId,
              cardDb,
              accumulatedCostRefs.get(EFFECT_SOURCE_SNAPSHOT_REF)
                ?.sourceIdentity ??
                accumulatedCostRefs.get(EFFECT_SOURCE_SNAPSHOT_REF)
                  ?.sourceCardSnapshot
            ),
          },
        });
      }
    }

    // Track selected card IDs as cost result refs based on cost type
    if (
      cost.type === "TRASH_FROM_HAND" ||
      cost.type === "TRASH_NAMED_CARD_FROM_HAND_OR_STAGE" ||
      cost.type === "TRASH_SELF" ||
      cost.type === "TRASH_OWN_CHARACTER"
    ) {
      const existing = accumulatedCostRefs.get("__cost_cards_trashed") ?? {
        targetInstanceIds: [],
        count: 0,
      };
      accumulatedCostRefs.set("__cost_cards_trashed", {
        targetInstanceIds: [...existing.targetInstanceIds, ...selected],
        count: existing.count + selected.length,
      });
    } else if (
      cost.type === "RETURN_OWN_CHARACTER_TO_HAND" ||
      cost.type === "PLACE_OWN_CHARACTER_TO_DECK"
    ) {
      const existing = accumulatedCostRefs.get("__cost_cards_returned") ?? {
        targetInstanceIds: [],
        count: 0,
      };
      accumulatedCostRefs.set("__cost_cards_returned", {
        targetInstanceIds: [...existing.targetInstanceIds, ...selected],
        count: existing.count + selected.length,
      });
    } else if (cost.type === "PLACE_STAGE_TO_DECK") {
      // OPT-866 review: the EITHER Stage selection fills
      // CARDS_PLACED_TO_DECK_THIS_WAY, as the fixed own-Stage payment does.
      const existing = accumulatedCostRefs.get("__cost_cards_placed_to_deck") ?? {
        targetInstanceIds: [],
        count: 0,
      };
      accumulatedCostRefs.set("__cost_cards_placed_to_deck", {
        targetInstanceIds: existing.targetInstanceIds,
        count: existing.count + selected.length,
      });
    } else if (cost.type === "KO_OWN_CHARACTER") {
      const existing = accumulatedCostRefs.get("__cost_characters_ko") ?? {
        targetInstanceIds: [],
        count: 0,
      };
      accumulatedCostRefs.set("__cost_characters_ko", {
        targetInstanceIds: [...existing.targetInstanceIds, ...selected],
        count: existing.count + selected.length,
      });
    }

    // Only trash payments publish CARD_TRASHED. Stage-side named-card payment
    // already emitted the canonical identity-bearing event via trashStage;
    // Character trash also emits one identity-bearing event per moved card.
    // Hand-side payment emits one aggregate hand-trash event with causal
    // provenance. Other selectable costs use this same resume
    // branch (including ST13-001's Character-to-Life cost), so emitting it
    // unconditionally fabricated a trash event for unrelated zone transitions.
    if (
      cost.type === "TRASH_FROM_HAND" ||
      (cost.type === "TRASH_NAMED_CARD_FROM_HAND_OR_STAGE" && !selectedStage)
    ) {
      if (selected.length > 0) events.push(handTrashEvent(state, controller, selected.length, "COST", sourceCardInstanceId, controller, new Map(topFrame.resultRefs)));
    }
  } else {
    return { kind: "waiting", state, events: [], resolved: false };
  }

  const block = topFrame.effectBlock;
  const nextCostIndex = topFrame.currentCostIndex + 1;

  // OPT-429: this cost is fully paid — retire its frame before paying the
  // next one. payCostsWithSelection pushes a fresh frame whenever a later
  // cost prompts, so leaving the consumed frame underneath orphaned it once
  // the chain resolved (mirrors resumeAfterBranchPick, which pops first).
  nextState = popFrame(nextState);

  if (nextCostIndex < topFrame.costs.length) {
    const remainingCostResult = payCostsWithSelection(
      nextState,
      topFrame.costs,
      nextCostIndex,
      controller,
      cardDb,
      sourceCardInstanceId,
      block,
      services,
      topFrame.effectDescription,
      transactionBaseline,
      events,
    );

    if (remainingCostResult.replaced) {
      return finishReplacedLifeCost(
        remainingCostResult.state,
        remainingCostResult.events,
        topFrame.effectBlock,
        sourceCardInstanceId,
        controller,
        topFrame.pendingTriggers,
        cardDb,
        services,
        new Map(topFrame.resultRefs),
        topFrame.triggerOrderingGroup,
      );
    }

    if (remainingCostResult.cannotPay) {
      return abandonedResume(services.reportTriggers(
        withdrawUnactivatedTrashMain(remainingCostResult.state, topFrame),
        topFrame.pendingTriggers,
        cardDb,
        eventsForCostAbandon(topFrame),
      ));
    }

    nextState = remainingCostResult.state;
    events.length = 0;
    events.push(...remainingCostResult.events);

    if (remainingCostResult.pendingPrompt) {
      // Persist accumulated cost refs and queued triggers into the new frame
      // (mirrors resumeAfterBranchPick — dropping pendingTriggers here would
      // lose triggers queued behind the cost chain).
      const newTop = peekFrame(nextState);
      if (newTop) {
        nextState = updateTopFrame(nextState, {
          resultRefs: topFrame.resultRefs,
          costResultRefs: [...accumulatedCostRefs.entries()].map(
            ([key, value]) => [key, value]
          ),
          pendingTriggers: topFrame.pendingTriggers,
        });
      }
      return { kind: "waiting",
        state: nextState,
        events,
        resolved: false,
        pendingPrompt: remainingCostResult.pendingPrompt,
      };
    }

    // Merge remaining cost results into accumulated refs
    mergeCostRefs(accumulatedCostRefs, remainingCostResult.costResult);
  }

  return finishCostsAndRunActions(
    nextState,
    events,
    topFrame,
    accumulatedCostRefs,
    controller,
    sourceCardInstanceId,
    cardDb,
    services
  );
}
