import { z } from "zod";
import { END_PHASE_STAGES, END_PHASE_STEPS, type GameEventType } from "../types.js";
import { EFFECT_STACK_FRAME_KINDS } from "../engine/frame-kinds.js";
import { GAME_END_REASON_CODES } from "../../../../shared/game-types.js";

const EffectSourceIdentity = z.strictObject({ instanceId: z.string(), cardId: z.string(), cardType: z.enum(["Leader", "Character", "Event", "Stage"]) });

const PlayerIndex = z.union([z.literal(0), z.literal(1)]);
export const ActivatedSourceIdentity = z.strictObject({ instanceId: z.string(), cardId: z.string(), controller: PlayerIndex, effectBlockId: z.string() });
const FiniteNumber = z.number().finite();
const NonNegativeInteger = z.number().int().nonnegative();
const NullableString = z.string().nullable();
const StringArray = z.array(z.string());

const DonInstance = z.strictObject({
  instanceId: z.string(),
  state: z.enum(["ACTIVE", "RESTED"]),
  attachedTo: NullableString,
});

export const CardInstance = z.strictObject({
  instanceId: z.string(),
  cardId: z.string(),
  zone: z.enum([
    "LEADER",
    "CHARACTER",
    "STAGE",
    "COST_AREA",
    "HAND",
    "DECK",
    "TRASH",
    "LIFE",
    "DON_DECK",
    "REMOVED_FROM_GAME",
  ]),
  state: z.enum(["ACTIVE", "RESTED"]),
  attachedDon: z.array(DonInstance),
  turnPlayed: z.number().int().nullable(),
  controller: PlayerIndex,
  owner: PlayerIndex,
});

const LifeCard = z.strictObject({
  instanceId: z.string(),
  cardId: z.string(),
  face: z.enum(["UP", "DOWN"]),
});

const PlayerState = z.strictObject({
  playerId: z.string(),
  leader: CardInstance,
  characters: z.tuple([
    CardInstance.nullable(),
    CardInstance.nullable(),
    CardInstance.nullable(),
    CardInstance.nullable(),
    CardInstance.nullable(),
  ]),
  stage: CardInstance.nullable(),
  donCostArea: z.array(DonInstance),
  hand: z.array(CardInstance),
  deck: z.array(CardInstance),
  trash: z.array(CardInstance),
  donDeck: z.array(DonInstance),
  life: z.array(LifeCard),
  removedFromGame: z.array(CardInstance),
  deckList: z.array(
    z.strictObject({ cardId: z.string(), count: NonNegativeInteger })
  ),
  connected: z.boolean(),
  awayReason: z.enum(["LEFT", "DISCONNECTED"]).nullable(),
  rejoinDeadlineAt: FiniteNumber.nullable(),
  sleeveUrl: NullableString,
  donArtUrl: NullableString,
  donBackUrl: NullableString.optional(),
});

const BattleContext = z.strictObject({
  battleId: z.string(),
  attackerInstanceId: z.string(),
  targetInstanceId: z.string(),
  attackerPower: FiniteNumber,
  defenderPower: FiniteNumber,
  counterPowerAdded: FiniteNumber,
  counterPowerByInstance: z.record(z.string(), FiniteNumber).optional(),
  blockerActivated: z.boolean(),
  damagesRemaining: NonNegativeInteger.optional(),
});

const PerformedAction = z.strictObject({
  actionType: z.string(),
  timestamp: FiniteNumber,
  controller: PlayerIndex.optional(),
  cardId: z.string().optional(),
  cardType: z.string().optional(),
  baseCost: FiniteNumber.optional(),
  attackerInstanceId: z.string().optional(),
  targetType: z.enum(["LEADER", "CHARACTER"]).optional(),
  targetController: PlayerIndex.optional(),
});

export const TurnState = z.strictObject({
  number: NonNegativeInteger,
  activePlayerIndex: PlayerIndex,
  firstPlayerIndex: PlayerIndex.optional(),
  phase: z.enum(["REFRESH", "DRAW", "DON", "MAIN", "END"]),
  battleSubPhase: z
    .enum([
      "ATTACK_STEP",
      "BLOCK_STEP",
      "COUNTER_STEP",
      "DAMAGE_STEP",
      "END_OF_BATTLE",
    ])
    .nullable(),
  battle: BattleContext.nullable(),
  oncePerTurnUsed: z.record(z.string(), StringArray),
  actionsPerformedThisTurn: z.array(PerformedAction),
  extraTurnsPending: NonNegativeInteger.optional(),
  deckHitZeroThisTurn: z.tuple([z.boolean(), z.boolean()]),
  triggerStagingInstanceIds: StringArray.optional(),
});

const PromptSourceCard = z.strictObject({
  cardId: z.string(),
  instanceId: z.string(),
});

const PromptOptions = z.discriminatedUnion("promptType", [
  z.strictObject({
    promptType: z.literal("SELECT_BLOCKER"),
    validTargets: StringArray,
    optional: z.boolean(),
    timeoutMs: FiniteNumber,
  }),
  z.strictObject({
    promptType: z.literal("REVEAL_TRIGGER"),
    sourceCard: PromptSourceCard.optional(),
    actionLabel: z.string().optional(),
    cards: z.array(CardInstance),
    effectDescription: z.string(),
    optional: z.boolean(),
    timeoutMs: FiniteNumber,
  }),
  z.strictObject({
    promptType: z.literal("ARRANGE_TOP_CARDS"),
    sourceCard: PromptSourceCard.optional(),
    actionLabel: z.string().optional(),
    cards: z.array(CardInstance),
    effectDescription: z.string(),
    canSendToBottom: z.boolean(),
    validTargets: StringArray.optional(),
    restDestination: z.string().optional(),
    maxKeep: NonNegativeInteger.optional(),
    restOrderMatters: z.boolean().optional(),
  }),
  z.strictObject({
    promptType: z.literal("SELECT_TARGET"),
    sourceCard: PromptSourceCard.optional(),
    actionLabel: z.string().optional(),
    cards: z.array(CardInstance),
    validTargets: StringArray,
    effectDescription: z.string(),
    instruction: z.string().optional(),
    countMin: NonNegativeInteger,
    countMax: NonNegativeInteger,
    ctaLabel: z.string(),
    blindSelection: z.boolean().optional(),
    aggregateConstraint: z
      .strictObject({
        property: z.enum(["power", "cost"]),
        operator: z.enum(["<=", ">=", "=="]),
        value: FiniteNumber,
      })
      .optional(),
    uniquenessConstraint: z
      .strictObject({ field: z.enum(["name", "color"]) })
      .optional(),
    namedDistribution: z.strictObject({ names: StringArray }).optional(),
    dualTargets: z
      .strictObject({
        slots: z.array(
          z.strictObject({
            validIds: StringArray,
            countMin: NonNegativeInteger,
            countMax: NonNegativeInteger,
          })
        ),
      })
      .optional(),
  }),
  z.strictObject({
    promptType: z.literal("REDISTRIBUTE_DON"),
    sourceCard: PromptSourceCard.optional(),
    actionLabel: z.string().optional(),
    validSourceCardIds: StringArray,
    validTargetCardIds: StringArray,
    maxTransfers: NonNegativeInteger,
    effectDescription: z.string(),
  }),
  z.strictObject({
    promptType: z.literal("PLAYER_CHOICE"),
    sourceCard: PromptSourceCard.optional(),
    actionLabel: z.string().optional(),
    choices: z.array(
      z.strictObject({
        id: z.string(),
        label: z.string(),
        disabled: z.boolean().optional(),
      })
    ),
    effectDescription: z.string(),
    sourceEffectDescription: z.string().optional(),
    source: z.enum(["PREGAME", "EFFECT"]).optional(),
    confirmOrSkip: z.boolean().optional(),
    donIdentityReturn: z.strictObject({
      countMin: z.number().int().positive(),
      countMax: z.number().int().positive(),
      groups: z.array(z.strictObject({
        donIds: z.array(z.string().min(1)).min(1),
        label: z.string().min(1),
      })).min(1),
    }).optional(),
    donReturn: z
      .strictObject({
        count: NonNegativeInteger,
        sources: z.array(
          z.strictObject({
            id: z.string(),
            label: z.string(),
            max: NonNegativeInteger,
            kind: z.enum(["COST_ACTIVE", "COST_RESTED", "ATTACHED"]),
          })
        ),
      })
      .optional(),
  }),
  z.strictObject({
    promptType: z.literal("OPTIONAL_EFFECT"),
    sourceCard: PromptSourceCard.optional(),
    actionLabel: z.string().optional(),
    effectDescription: z.string(),
    cards: z.array(CardInstance).optional(),
  }),
]);

const PendingPrompt = z.strictObject({
  promptId: z.string().optional(),
  options: PromptOptions,
  respondingPlayer: PlayerIndex,
  resumeContext: z.unknown(),
  blindSlots: z
    .array(z.strictObject({ token: z.string(), instanceId: z.string() }))
    .optional(),
});

const executionContextBase = {
  seed: z.string(),
  idCounter: NonNegativeInteger,
  clockEpochMs: FiniteNumber,
  clockCounter: NonNegativeInteger,
  actionBudget: z.strictObject({
    limit: NonNegativeInteger,
    consumed: NonNegativeInteger,
  }),
  trace: z.strictObject({ gameId: z.string(), traceId: z.string() }),
};

/**
 * Version 2 stream counters (OPT-888): words consumed, always even (a draw
 * takes two words) and below ChaCha20's 2^32-block counter space.
 */
const RngStreamCounter = NonNegativeInteger.refine(
  (value) => value % 2 === 0 && value < 2 ** 36,
  { message: "RNG stream counter must be an even word count below 2^36" },
);

// The execution-context version is independent of the game-state schema
// version (SAVED-STATE-COMPATIBILITY.md §1): version 1 is Mulberry32, version
// 2 the per-stream ChaCha20 generator. Both are readable at every schema
// version.
const ExecutionContext = z.discriminatedUnion("version", [
  z.strictObject({
    version: z.literal(1),
    ...executionContextBase,
    rngState: FiniteNumber,
  }),
  z.strictObject({
    version: z.literal(2),
    ...executionContextBase,
    rngCounters: z.strictObject({
      pregame: RngStreamCounter,
      deck0: RngStreamCounter,
      deck1: RngStreamCounter,
      blindHand: RngStreamCounter,
    }),
  }),
]);

const PregameState = z.strictObject({
  phase: z.enum([
    "PRIORITY_ROLLING",
    "PRIORITY_CHOICE",
    "START_OF_GAME_FX",
    "HAND_DEAL",
    "MULLIGAN_DECISIONS",
    "LIFE_PLACEMENT",
    "DONE",
  ]),
  priorityRolls: z.tuple([FiniteNumber, FiniteNumber]).nullable(),
  priorityDeciderIndex: PlayerIndex.nullable(),
  firstPlayerIndex: PlayerIndex.nullable(),
  mulliganDecisions: z.tuple([z.boolean().nullable(), z.boolean().nullable()]),
  startOfGameEffectsResolved: z.tuple([z.boolean(), z.boolean()]),
});

const ReturnToDeckArrangement = z.strictObject({
  targetIds: StringArray,
  orderedOwnerGroups: z.array(
    z.strictObject({
      owner: PlayerIndex,
      targetIds: StringArray,
    })
  ),
  remainingOwners: z.array(PlayerIndex),
});

/**
 * The runtime (version 2) shape. A version 1 frame has no `stage`; the
 * converter gives it `LEGACY_SCHEDULED_ACTIONS` before this schema runs, so
 * `stage` is required here. Stage semantics are checked in
 * game-state-schema.ts (`frameInvariantViolation`).
 */
const PhaseBoundaryContinuation = z.strictObject({
  awaitingOrder: z.literal(true).optional(),
  kind: z.literal("END_PHASE"),
  endingPlayerIndex: PlayerIndex,
  stage: z.enum(END_PHASE_STAGES),
  remainingScheduledActions: z.array(
    z.strictObject({
      action: z.unknown(),
      controller: PlayerIndex,
      sourceEffectId: z.string(),
      sourceCardSnapshot: CardInstance.optional(),
      sourceIdentity: ActivatedSourceIdentity.optional(),
      step: z.enum(END_PHASE_STEPS).optional(),
    })
  ),
  activatedWaveEffects: StringArray.optional(),
});

const ReplacementEvent = z.enum([
  "WOULD_BE_KO",
  "WOULD_BE_REMOVED_FROM_FIELD",
  "WOULD_LEAVE_FIELD",
  "WOULD_BE_RESTED",
  "WOULD_LOSE_GAME",
  "WOULD_TAKE_DAMAGE",
  "LIFE_ADDED_TO_HAND",
]);

/** OPT-963 REPLACEMENT frame (version 3). */
const ReplacementContinuation = z.strictObject({
  visitedEffectIds: StringArray.optional(),
  cause: z.enum(["battle", "effect"]).optional(),
  causingController: PlayerIndex.optional(),
  orderingEffectIds: StringArray.optional(),
  effectId: z.string(),
  targetInstanceId: z.string(),
  event: ReplacementEvent,
});

/** OPT-963 REPLACEMENT_BATCH frame (version 3). */
const ReplacementBatchContinuation = z.strictObject({
  visitedEffectIds: StringArray.optional(),
  events: z.array(ReplacementEvent).min(1).optional(),
  cause: z.enum(["battle", "effect"]).optional(),
  orderingEffectIds: StringArray.optional(),
  actionKind: z.enum(["KO", "RETURN_TO_HAND", "RETURN_TO_DECK", "SET_REST", "TRASH_CARD"]),
  event: ReplacementEvent,
  allTargetIds: StringArray,
  protectedIds: StringArray,
  pendingMatches: z.array(
    z.strictObject({
      effectId: z.string(),
      matchedTargetIds: StringArray,
      optional: z.boolean(),
    })
  ),
  currentMatchIndex: NonNegativeInteger,
  causingController: PlayerIndex,
  causingSource: EffectSourceIdentity.optional(),
  returnToDeckPosition: z.enum(["TOP", "BOTTOM"]).optional(),
});

/** OPT-963 BATTLE_DAMAGE frame (version 3). */
const BattleDamageContinuation = z.discriminatedUnion("stage", [
  z.strictObject({
    stage: z.literal("TRIGGER_WINDOW"),
    battleId: z.string(),
    damagedPlayerIndex: PlayerIndex,
    lifeCard: LifeCard,
  }),
  z.strictObject({
    stage: z.literal("TRIGGER_EFFECT"),
    battleId: z.string(),
    damagedPlayerIndex: PlayerIndex,
    lifeCardInstanceId: z.string(),
  }),
  z.strictObject({
    stage: z.literal("CHARACTER_KO_REPLACEMENT"),
    battleId: z.string(),
    targetInstanceId: z.string(),
    replacementEffectId: z.string().optional(),
    causingPlayerIndex: PlayerIndex,
    attackerIsCharacter: z.boolean(),
    resolution: z.enum(["REPLACED", "NOT_REPLACED"]).optional(),
  }),
]);

/** OPT-963 EFFECT_DAMAGE frame (version 3). */
const EffectDamageContinuation = z.discriminatedUnion("stage", [
  z.strictObject({
    stage: z.literal("TRIGGER_WINDOW"),
    damagedPlayerIndex: PlayerIndex,
    remainingDamages: NonNegativeInteger,
    dealt: NonNegativeInteger,
    sourceCardInstanceId: z.string(),
    controllerIndex: PlayerIndex,
    parentFrameId: z.string().optional(),
    lifeCard: LifeCard,
  }),
  z.strictObject({
    stage: z.literal("TRIGGER_EFFECT"),
    damagedPlayerIndex: PlayerIndex,
    remainingDamages: NonNegativeInteger,
    dealt: NonNegativeInteger,
    sourceCardInstanceId: z.string(),
    controllerIndex: PlayerIndex,
    parentFrameId: z.string().optional(),
    lifeCardInstanceId: z.string(),
  }),
]);

export const StackFrameCore = z.strictObject({
  /** OPT-940 frame-kind contract; optional in v1, validated against content. */
  kind: z.enum(EFFECT_STACK_FRAME_KINDS).optional(),
  id: z.string(),
  sourceCardInstanceId: z.string(),
  controller: PlayerIndex,
  effectDescription: z.string().optional(),
  remainingActionsController: PlayerIndex.optional(),
  effectBlock: z.unknown(),
  phase: z.enum([
    "AWAITING_OPTIONAL_RESPONSE",
    "AWAITING_COST_SELECTION",
    "AWAITING_TARGET_SELECTION",
    "AWAITING_ARRANGE_CARDS",
    "AWAITING_PLAYER_CHOICE",
    "INTERRUPTED_BY_TRIGGERS",
    "AWAITING_TRIGGER_ORDER_SELECTION",
    "AWAITING_BATCH_RESUME",
    "AWAITING_TRIGGER_REVEAL",
  ]),
  pausedAction: z.unknown().nullable(),
  remainingActions: z.array(z.unknown()),
  resultRefs: z.array(z.tuple([z.string(), z.unknown()])),
  validTargets: StringArray,
  returnToDeckArrangement: ReturnToDeckArrangement.optional(),
  fieldToLifeTargetIds: StringArray.optional(),
  giveDonIdentity: z
    .strictObject({ owner: PlayerIndex, recipient: z.string() })
    .optional(),
  donDistribution: z
    .strictObject({
      round: z.number().int().positive(),
      allocation: z.array(z.tuple([z.string(), z.number().int().nonnegative()])),
    })
    .optional(),
  priorActionSucceeded: z.boolean().optional(),
  simultaneousGroup: z.unknown().optional(),
  phaseBoundaryContinuation: PhaseBoundaryContinuation.optional(),
  replacement: ReplacementContinuation.optional(),
  replacementBatch: ReplacementBatchContinuation.optional(),
  battleDamage: BattleDamageContinuation.optional(),
  battleCompletion: z.strictObject({
    battleId: z.string().min(1),
    attackerInstanceId: z.string().min(1),
    targetInstanceId: z.string().min(1),
    turnPlayerIndex: PlayerIndex,
    turnNumber: NonNegativeInteger,
    aborted: z.boolean(),
  }).optional(),
  effectDamage: EffectDamageContinuation.optional(),
  costs: z.array(z.unknown()),
  currentCostIndex: NonNegativeInteger,
  costsPaid: z.boolean(),
  oncePerTurnMarked: z.boolean(),
  costResultRefs: z.array(
    z.tuple([
      z.string(),
      z.strictObject({ targetInstanceIds: StringArray, count: FiniteNumber }),
    ])
  ),
  costTransactionState: z.unknown().optional(),
  costExpectedRoot: z.unknown().optional(),
  costReplacementAction: z.unknown().optional(),
  costReplacementChecked: z.boolean().optional(),
  costReplacementResolution: z.enum(["REPLACED", "NOT_REPLACED"]).optional(),
  pendingTriggers: z.array(z.unknown()),
  simultaneousTriggers: z.array(z.unknown()),
  triggerOrderingGroup: z
    .strictObject({
      triggers: z.array(z.unknown()),
      resolvedTriggerIds: StringArray,
    })
    .optional(),
  accumulatedEvents: z.array(z.unknown()),
  eventActivationCompletion: z.unknown().optional(),
  ruleTrashForPlay: z.unknown().optional(),
  stateDistributionForPlay: z.unknown().optional(),
  batchResumeMarker: z.unknown().optional(),
  costArrangeStage: z.boolean().optional(),
  namedPlayCostTargetId: z.string().optional(),
  costDeclineAbandonsEffect: z.boolean().optional(),
});

export const PersistedGameStateV3 = z.strictObject({
  fieldTrashSemanticsVersion: z.union([z.literal(8), z.literal(9)]).optional(),
  costSemanticsVersion: z.union([z.literal(6), z.literal(7), z.literal(8), z.literal(9)]).optional(),
  id: z.string(),
  executionContext: ExecutionContext,
  players: z.tuple([PlayerState, PlayerState]),
  turn: TurnState,
  pregame: PregameState.nullable(),
  activeEffects: z.array(z.unknown()),
  prohibitions: z.array(z.unknown()),
  scheduledActions: z.array(z.unknown()),
  oneTimeModifiers: z.array(z.unknown()),
  triggerRegistry: z.array(z.unknown()),
  pendingPrompt: PendingPrompt.nullable(),
  promptRespondingPlayer: PlayerIndex.nullable().optional(),
  effectStack: z.array(StackFrameCore),
  pendingEventActivationEvents: z.array(z.strictObject({
    type: z.string(),
    playerIndex: PlayerIndex.optional(),
    payload: z.unknown().optional(),
    propagation: z.strictObject({
      triggerScanned: z.literal(true).optional(),
      eventLogEmitted: z.literal(true).optional(),
    }).optional(),
  })).optional(),
  eventLog: z.array(z.unknown()),
  status: z.enum(["IN_PROGRESS", "FINISHED", "ABANDONED"]),
  winner: PlayerIndex.nullable(),
  winReason: NullableString,
  engineOutcome: z.unknown().nullable().optional(),
  endReasonCode: z.enum(GAME_END_REASON_CODES).nullable().optional(),
  engineActionCount: NonNegativeInteger.optional(),
});

const CardRef = z.strictObject({ instanceId: z.string(), cardId: z.string() });
const UndoZoneSchema = z.enum([
  "HAND", "DECK", "TRASH", "LIFE", "LEADER", "CHARACTER", "STAGE", "REMOVED",
  "DON_DECK", "DON_COST_AREA", "DON_ATTACHED",
]);
const UndoCardMoveSchema = z.strictObject({
  owner: PlayerIndex,
  fromInstanceId: z.string(),
  toInstanceId: z.string(),
  from: UndoZoneSchema,
  to: UndoZoneSchema,
  cardId: z.string().optional(),
  fromAttachedTo: z.string().nullable().optional(),
  toAttachedTo: z.string().nullable().optional(),
});
const EmptyPayload = z.strictObject({});
const EventPayloadSchemas = {
  PHASE_CHANGED: z.strictObject({ from: z.string(), to: z.string() }),
  TURN_STARTED: EmptyPayload,
  TURN_ENDED: EmptyPayload,
  CARD_PLAYED: z.strictObject({
    cardId: z.string(),
    cardInstanceId: z.string(),
    zone: z.string(),
    source: z.string(),
    playedRested: z.boolean().optional(),
    sourceZone: z.string().optional(),
  }),
  CARD_KO: z.strictObject({
    sourceZone: z.enum(["DECK", "HAND", "TRASH", "LIFE", "LEADER", "CHARACTER", "STAGE", "DON_DECK", "COST_AREA"]).optional(),
    sourceController: PlayerIndex.optional(),
    causingController: PlayerIndex.optional(),
    movementCause: z.enum(["EFFECT", "COST", "RULE", "BATTLE"]).optional(),
    cardInstanceId: z.string(),
    newCardInstanceId: z.string().optional(),
    cardId: z.string(),
    cause: z.string(),
    causeCardInstanceId: z.string().optional(),
    preKO_donCount: FiniteNumber,
    preKO_basePower: FiniteNumber.optional(),
    preKO_keywords: z.array(z.string()).optional(),
    preKO_negated: z.literal(true).optional(),
    cardType: z.literal("STAGE").optional(),
  }),
  CARD_DRAWN: z.strictObject({
    cardId: z.string(),
    cardInstanceId: z.string().optional(),
    source: z.string().optional(),
    effectSourceCardId: z.string().optional(),
  }),
  CARD_TRASHED: z.strictObject({
    effectSourceCardId: z.string().optional(),
    effectSourceController: PlayerIndex.optional(),
    sourceZone: z.enum(["DECK", "HAND", "TRASH", "LIFE", "LEADER", "CHARACTER", "STAGE", "DON_DECK", "COST_AREA"]).optional(),
    sourceController: PlayerIndex.optional(),
    causingController: PlayerIndex.optional(),
    movementCause: z.enum(["EFFECT", "COST", "RULE", "BATTLE"]).optional(),
    cardId: z.string().optional(),
    cardInstanceId: z.string().optional(),
    newCardInstanceId: z.string().optional(),
    count: FiniteNumber.optional(),
    reason: z.string(),
    from: z.string().optional(),
    cards: z.array(CardRef).optional(),
  }),
  CARD_RETURNED_TO_HAND: z.strictObject({
    sourceZone: z.enum(["DECK", "HAND", "TRASH", "LIFE", "LEADER", "CHARACTER", "STAGE", "DON_DECK", "COST_AREA"]).optional(),
    sourceController: PlayerIndex.optional(),
    causingController: PlayerIndex.optional(),
    movementCause: z.enum(["EFFECT", "COST", "RULE", "BATTLE"]).optional(),
    cardInstanceId: z.string(),
    newCardInstanceId: z.string().optional(),
    cardId: z.string(),
    source: z.string().optional(),
  }),
  CARD_ADDED_TO_LIFE: z.strictObject({
    sourceZone: z.enum(["DECK", "HAND", "TRASH", "LIFE", "LEADER", "CHARACTER", "STAGE", "DON_DECK", "COST_AREA"]).optional(),
    sourceController: PlayerIndex.optional(),
    causingController: PlayerIndex.optional(),
    movementCause: z.enum(["EFFECT", "COST", "RULE", "BATTLE"]).optional(),
    cardInstanceId: z.string(),
    newCardInstanceId: z.string(),
    cardId: z.string(),
    face: z.enum(["UP", "DOWN"]).optional(),
  }),
  CARD_ADDED_TO_HAND_FROM_LIFE: z.strictObject({
    cardId: z.string().optional(),
    cardInstanceId: z.string().optional(),
    count: FiniteNumber.optional(),
    sourceFace: z.enum(["UP", "DOWN"]).optional(),
  }),
  LIFE_CARD_FACE_CHANGED: z.strictObject({ face: z.enum(["UP", "DOWN"]) }),
  ATTACK_DECLARED: z.strictObject({
    attackerInstanceId: z.string(),
    targetInstanceId: z.string(),
    attackerPower: FiniteNumber,
  }),
  ATTACK_TARGET_FINAL: z.strictObject({
    attackerInstanceId: z.string(),
    targetInstanceId: z.string(),
    redirected: z.boolean(),
  }),
  BLOCK_DECLARED: z.strictObject({ blockerInstanceId: z.string() }),
  COUNTER_USED: z.strictObject({
    cardId: z.string(),
    counterValue: FiniteNumber.optional(),
    counterTargetInstanceId: z.string().optional(),
    cardInstanceId: z.string().optional(),
    type: z.string().optional(),
  }),
  BATTLE_RESOLVED: EmptyPayload,
  DAMAGE_DEALT: z.strictObject({
    amount: FiniteNumber,
    damageSource: z.enum(["BATTLE", "EFFECT"]).optional(),
    damagedPlayerIndex: z.union([z.literal(0), z.literal(1)]).optional(),
    attackerInstanceId: z.string().optional(),
    attackerType: z.string().optional(),
    sourceCardInstanceId: z.string().optional(),
    target: z.string().optional(),
    lethal: z.boolean().optional(),
    firstDamageOfAttack: z.boolean().optional(),
    firstDamageOfEffect: z.boolean().optional(),
  }),
  TRIGGER_ACTIVATED: z.strictObject({
    cardId: z.string(),
    activated: z.boolean().optional(),
  }),
  DON_GIVEN_TO_CARD: z.strictObject({
    targetInstanceId: z.string().optional(),
    count: FiniteNumber,
  }),
  DON_DETACHED: z.strictObject({
    count: FiniteNumber.optional(),
    to: z.enum(["DON_DECK", "COST_AREA"]).optional(),
    fromCostArea: FiniteNumber.optional(),
    sources: z.array(z.strictObject({
      cardInstanceId: z.string(),
      count: FiniteNumber,
    })).optional(),
    donInstanceIds: z.array(z.string()).optional(),
  }),
  DON_PLACED_ON_FIELD: z.strictObject({
    count: FiniteNumber,
    donInstanceIds: z.array(z.string()).optional(),
  }),
  DON_STATE_CHANGED: EmptyPayload,
  CARD_STATE_CHANGED: z.strictObject({
    cardInstanceId: z.string().optional(),
    targetInstanceId: z.string().optional(),
    newState: z.string().optional(),
    error: z.string().optional(),
    cause: z.enum(["EFFECT", "EFFECT_COST"]).optional(),
    causingSource: EffectSourceIdentity.optional(),
    causingController: PlayerIndex.optional(),
  }),
  POWER_MODIFIED: z.strictObject({
    targetInstanceId: z.string(),
    amount: FiniteNumber.optional(),
    value: FiniteNumber.optional(),
  }),
  GAME_OVER: z.strictObject({
    winner: PlayerIndex.nullable().optional(),
    reason: z.string(),
    diagnostic: z.unknown().optional(),
  }),
  CARD_RETURNED_TO_DECK: z.strictObject({
    sourceZone: z.enum(["DECK", "HAND", "TRASH", "LIFE", "LEADER", "CHARACTER", "STAGE", "DON_DECK", "COST_AREA"]).optional(),
    sourceController: PlayerIndex.optional(),
    causingController: PlayerIndex.optional(),
    movementCause: z.enum(["EFFECT", "COST", "RULE", "BATTLE"]).optional(),
    cardInstanceId: z.string(),
    newCardInstanceId: z.string().optional(),
    cardId: z.string().optional(),
    position: z.string().optional(),
    sourceFace: z.enum(["UP", "DOWN"]).optional(),
  }),
  DON_SET_ACTIVE: z.strictObject({ count: FiniteNumber }),
  DON_RESTED: z.strictObject({ count: FiniteNumber }),
  CARDS_REVEALED: z.strictObject({
    cards: z.array(CardRef),
    source: z.string().optional(),
    visibility: z.enum(["BOTH", "CONTROLLER_ONLY"]),
    visibleTo: PlayerIndex.optional(),
  }),
  EFFECTS_NEGATED: z.strictObject({ targetInstanceIds: StringArray }),
  LIFE_CARD_TO_DECK: z.strictObject({ count: FiniteNumber }),
  LIFE_SCRIED: z.strictObject({ cards: z.array(CardRef), count: FiniteNumber }),
  LIFE_REORDERED: z.strictObject({ orderedInstanceIds: StringArray }),
  ATTACK_REDIRECTED: z.strictObject({ newTargetInstanceId: z.string() }),
  CARD_REMOVED_FROM_LIFE: z.strictObject({
    cardInstanceId: z.string(),
    newCardInstanceId: z.string().optional(),
  }),
  EXTRA_TURN_GRANTED: EmptyPayload,
  EVENT_ACTIVATED_FROM_HAND: z.strictObject({
    cardId: z.string().optional(),
    cardInstanceId: z.string(),
    costReducedAmount: FiniteNumber.optional(),
  }),
  EVENT_MAIN_RESOLVED_FROM_TRASH: z.strictObject({
    cardId: z.string().optional(),
    cardInstanceId: z.string(),
  }),
  EVENT_TRIGGER_RESOLVED: z.strictObject({
    cardId: z.string().optional(),
    cardInstanceId: z.string(),
  }),
  LIFE_CARD_TURNED_FACE_UP: z.strictObject({ count: FiniteNumber }),
  LIFE_CARD_TURNED_FACE_DOWN: z.strictObject({ count: FiniteNumber }),
  COMBAT_VICTORY: z.strictObject({
    cardInstanceId: z.string(),
    targetInstanceId: z.string(),
    grantedAttributes: z.record(z.string(), StringArray).optional(),
  }),
  CHARACTER_BATTLES: z.strictObject({
    cardInstanceId: z.string(),
    targetInstanceId: z.string(),
    grantedAttributes: z.record(z.string(), StringArray).optional(),
  }),
  END_OF_BATTLE: z.strictObject({
    attackerInstanceId: z.string(),
    targetInstanceId: z.string(),
    aborted: z.boolean(),
  }),
  BATTLE_ABORTED: z.strictObject({
    attackerInstanceId: z.string(),
    targetInstanceId: z.string(),
    reason: z.enum(["ATTACKER_LEFT_FIELD", "TARGET_LEFT_FIELD"]),
  }),
  LIFE_COUNT_BECOMES_ZERO: EmptyPayload,
  DRAW_OUTSIDE_DRAW_PHASE: z.strictObject({ count: FiniteNumber }),
  PREGAME_PRIORITY_ROLLED: z.strictObject({
    rolls: z.tuple([FiniteNumber, FiniteNumber]),
    priorityDeciderIndex: PlayerIndex,
  }),
  PREGAME_FIRST_PLAYER_DECIDED: z.strictObject({
    firstPlayerIndex: PlayerIndex,
  }),
  MULLIGAN_DECISION: z.strictObject({ redrew: z.boolean() }),
  PROMPT_AUTO_RESOLVED: z.strictObject({
    detail: z.string(),
    cardId: z.string().optional(),
  }),
  DECK_TOP_LOOKED: z.strictObject({ cards: z.array(CardRef), count: FiniteNumber }),
  CARDS_PLACED_IN_DECK: z.strictObject({
    count: FiniteNumber,
    position: z.enum(["TOP", "BOTTOM"]),
  }),
  DECK_SHUFFLED: EmptyPayload,
  UNDO_APPLIED: z.strictObject({
    stepLabel: z.string(),
    via: z.enum(["FREE", "ACCEPTED"]),
    moves: z.array(UndoCardMoveSchema),
  }),
  UNDO_DECLINED: z.strictObject({ stepLabel: z.string() }),
} satisfies Record<GameEventType, z.ZodType>;

export function validatePersistedGameStateCore(raw: unknown): string | null {
  const result = PersistedGameStateV3.safeParse(raw);
  if (result.success) return null;
  const issue = result.error.issues[0];
  return `${issue.path.join(".") || "state"}: ${issue.message}`;
}

export function hasValidEventPayload(
  type: GameEventType,
  payload: unknown
): boolean {
  return EventPayloadSchemas[type].safeParse(payload).success;
}
