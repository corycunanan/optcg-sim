"use client";

import { memo, useCallback } from "react";
import type {
  ActiveProhibition,
  CardDb,
  CardInstance,
  GameAction,
  PlayerState,
  TurnState,
} from "@shared/game-types";
import { hasRuntimeKeyword } from "@shared/effective-keyword";
import { isBlockerProhibited } from "@shared/blocker-prohibition";
import {
  matchesTargetFilter,
  type SharedTargetFilter,
  type SharedTargetFilterCard,
} from "@shared/target-filter";
import { cardNameAliases } from "@shared/card-names";
import { useActiveEffects } from "@/contexts/active-effects-context";
import { useFieldArrivals } from "@/hooks/use-field-arrivals";
import { isCounterEvent } from "@/lib/game/counter-eligibility";
import {
  counterEventTargetsOwnCard,
  counterTakesTarget,
} from "@/lib/game/counter-step";
import { EmptySlot } from "./empty-slot";
import {
  SQUARE,
  DON_DECK_CARD_H,
  FIELD_W,
  FIELD_H,
  CHAR_ROW_W,
  type DragPayload,
} from "./constants";
import {
  zone2Left,
  zone2Right,
  playerTop,
  playerCharTop,
  playerLeaderTop,
  charSlotCenters,
  leaderLeft,
  stgDonWidth,
  sideCardOffsetX,
  boardZoneKey,
} from "./board-geometry";
import { DonZone } from "./don-zone";
import { DeckPile } from "./deck-pile";
import { DonDeckPile } from "./don-deck-pile";
import { LifeZone } from "./life-zone";
import { DroppableCharSlot, DroppableOwnField, DroppableStageZone } from "./drop-zones";
import { PlayerFieldCard } from "./field-card";
import { DroppableTrashZone } from "./trash-zone";
import type { TargetCardSelectionState } from "@/lib/game/target-selection";
import type { PowerModPulse } from "@/hooks/use-power-modified-pulse";
import { useInteractionMode } from "./interaction-mode";

interface PlayerFieldProps {
  me: PlayerState | null;
  playerIndex: 0 | 1;
  bottomPlayerIndex: 0 | 1;
  owner: "me" | "opp";
  cardDb: CardDb;
  prohibitions?: ActiveProhibition[];
  activeDragType: string | null;
  activeDrag: DragPayload | null;
  /** Refresh Phase stand-up delays in seconds, by instance id (OPT-1058). */
  refreshDelays?: ReadonlyMap<string, number> | null;
  /** Returning DON!! still in flight to the cost area (OPT-1058). */
  hiddenDonIds?: ReadonlySet<string> | null;
  canInteract: boolean;
  canActivateMain: boolean;
  oncePerTurnUsed?: TurnState["oncePerTurnUsed"];
  canDragCounter: boolean;
  inBlockStep: boolean;
  selectedBlockerId: string | null;
  setSelectedBlockerId: (id: string | null) => void;
  onAction: (action: GameAction) => void;
  onPreviewZone: (preview: { type: "deck" | "trash" | "life"; owner: "me" | "opp" }) => void;
  /** Given DON!! may be dragged one at a time onto a recipient (OPT-1107). */
  givenDonDraggable?: boolean;
  /** Cost-area DON!! of this state answer a give pick by drag (OPT-1121). */
  giveDonDragState?: "ACTIVE" | "RESTED" | null;
  /** The cards the held given DON!! may drop on (OPT-1107). */
  donDropTargetIds?: ReadonlySet<string> | null;
  donCountAdjustments?: Map<string, number>;
  /** DON!! previewed under a card before a move is confirmed (OPT-1106). */
  previewDonCountByCard?: ReadonlyMap<string, number>;
  attackerInstanceId?: string | null;
  attackerCard?: CardInstance | null;
  blockerAlreadyDeclared?: boolean;
  defenderInstanceId?: string | null;
  /** The battle target is a Blocker that took the attack (orange ring). */
  defenderBlocked?: boolean;
  counterPulseIds?: Set<string>;
  winnerPulseIds?: Set<string>;
  powerModPulses?: ReadonlyMap<string, PowerModPulse>;
  effectsNegatedPulses?: ReadonlyMap<string, string>;
  attackRedirectedPulses?: ReadonlyMap<string, number>;
  lifeTriggerPulse?: boolean;
  lifeDamagePulseNonce?: number;
  lifeScriedPulseNonce?: number;
  /** OPT-1055: restarts the deck riffle when this player's deck shuffles. */
  deckShuffleNonce?: number;
  /** Active arrivals keyed by anchor-derived bottom pile zone keys. */
  pileArrivingCounts?: ReadonlyMap<string, number>;
  /** Field cards whose flight has not landed yet; they stay hidden in their
   *  slot until it does (OPT-1054). */
  arrivingInstanceIds?: ReadonlySet<string>;
  targetSelectionById?: ReadonlyMap<string, TargetCardSelectionState>;
  onTargetToggle?: (instanceId: string) => void;
}

function PlayerFieldComponent({
  me,
  playerIndex,
  bottomPlayerIndex,
  owner,
  cardDb,
  prohibitions = [],
  activeDragType,
  activeDrag,
  refreshDelays,
  hiddenDonIds,
  canInteract,
  canActivateMain,
  oncePerTurnUsed,
  canDragCounter,
  inBlockStep,
  selectedBlockerId,
  setSelectedBlockerId,
  onAction,
  onPreviewZone,
  givenDonDraggable,
  giveDonDragState,
  donDropTargetIds,
  donCountAdjustments,
  previewDonCountByCard,
  attackerInstanceId,
  attackerCard,
  blockerAlreadyDeclared = false,
  defenderInstanceId,
  defenderBlocked,
  counterPulseIds,
  winnerPulseIds,
  powerModPulses,
  effectsNegatedPulses,
  attackRedirectedPulses,
  lifeTriggerPulse,
  lifeDamagePulseNonce,
  lifeScriedPulseNonce,
  deckShuffleNonce,
  pileArrivingCounts,
  arrivingInstanceIds,
  targetSelectionById,
  onTargetToggle,
}: PlayerFieldProps) {
  const interactionMode = useInteractionMode();
  const activeEffects = useActiveEffects();
  const attackerData = attackerCard ? cardDb[attackerCard.cardId] : undefined;
  const attackerUnblockable = attackerCard
    ? hasRuntimeKeyword(
        attackerCard.instanceId,
        attackerData?.keywords,
        activeEffects,
        "UNBLOCKABLE",
      )
    : false;
  // Block Step candidates: any of the defender's Leader or Characters that is
  // active and holds an effective [Blocker]. A Leader only qualifies through a
  // granted [Blocker] (OPT-834: OP16-048 on an all-names Leader).
  const isBlockerCandidate = (card: CardInstance): boolean => {
    if (
      interactionMode === "spectator" ||
      !inBlockStep ||
      blockerAlreadyDeclared ||
      attackerUnblockable ||
      card.state !== "ACTIVE"
    ) {
      return false;
    }
    const cardData = cardDb[card.cardId];
    const blockerProhibited = isBlockerProhibited(
      prohibitions,
      {
        instanceId: card.instanceId,
        controller: card.controller,
        cardType: cardData?.type ?? "Character",
      },
      playerIndex,
      attackerInstanceId ?? null,
      {
        matchesFilter: (filter) =>
          matchesBlockerFilter(card, cardData, filter, activeEffects),
      },
    );
    return (
      !blockerProhibited &&
      hasRuntimeKeyword(
        card.instanceId,
        cardData?.keywords,
        activeEffects,
        "BLOCKER",
      )
    );
  };
  const leaderBlockerEligible = me?.leader
    ? isBlockerCandidate(me.leader)
    : false;
  // While a Blocker can be chosen, cards that cannot block dim (the battle
  // target keeps full brightness), so candidates read without a ring.
  const blockChoiceOpen =
    interactionMode !== "spectator" &&
    !!inBlockStep &&
    !blockerAlreadyDeclared &&
    !attackerUnblockable;
  const blockDimmed = (card: CardInstance, candidate: boolean) =>
    blockChoiceOpen && !candidate && defenderInstanceId !== card.instanceId;
  const zoneKey = (zone: string) =>
    boardZoneKey(playerIndex, bottomPlayerIndex, zone);
  const handlePreviewLife = useCallback(
    () => onPreviewZone({ type: "life", owner }),
    [onPreviewZone, owner],
  );
  // Detect newly-arrived cards so the summon-entry pop plays on mount
  // (OPT-274). `useFieldArrivals` compares against the previous render's
  // instanceIds and seeds empty on the first render.
  const fieldIds: string[] = [];
  if (me?.leader) fieldIds.push(me.leader.instanceId);
  for (const c of me?.characters ?? []) {
    if (c) fieldIds.push(c.instanceId);
  }
  const arrivals = useFieldArrivals(fieldIds);
  const draggedHandData =
    activeDrag?.type === "hand-card" ? cardDb[activeDrag.card.cardId] : undefined;
  // Counter Step (Prompt Spec §7.3): a Character or Stage Counter, and a
  // Counter Event that targets one of your own cards, drop on that card. A
  // Counter Event with no target on your side drops anywhere on your field.
  const targetedCounterEvent =
    canDragCounter && counterEventTargetsOwnCard(draggedHandData);
  const eventFieldDropActive =
    draggedHandData?.type === "Event" &&
    (canInteract ||
      (canDragCounter && isCounterEvent(draggedHandData) && !targetedCounterEvent));
  const characterCounterDragActive =
    (canDragCounter &&
      (draggedHandData?.type === "Character" || draggedHandData?.type === "Stage")) ||
    targetedCounterEvent;
  // A Counter Event takes only the kind of card its text names: a
  // Leader-only Event (OP10-019) never lights a Character, and the reverse.
  const leaderCounterTarget =
    characterCounterDragActive && counterTakesTarget(draggedHandData, "leader");
  const characterCounterTarget =
    characterCounterDragActive &&
    counterTakesTarget(draggedHandData, "character");
  const playSignalActive =
    activeDrag?.type !== "hand-card" || activeDrag.affordable !== false;
  // Empty slots and the Stage take a play only in your Main Phase, or an
  // untargeted Counter Event in the Counter Step; a Counter drag never
  // lights them.
  const slotDragType =
    canInteract || eventFieldDropActive ? activeDragType : null;

  return (
    <>
      <DroppableOwnField
        active={eventFieldDropActive}
        signalActive={eventFieldDropActive && playSignalActive}
        style={{ left: zone2Left, top: playerTop, width: CHAR_ROW_W, height: FIELD_H }}
      />

      {/* Zone 1 (left): Life */}
      <LifeZone
        life={me?.life ?? []}
        cardDb={cardDb}
        zoneKey={zoneKey("life")}
        sleeveUrl={me?.sleeveUrl}
        arrivingCount={pileArrivingCounts?.get(zoneKey("life"))}
        triggerPulse={lifeTriggerPulse}
        damagePulseNonce={lifeDamagePulseNonce}
        scryPulseNonce={lifeScriedPulseNonce}
        onInspect={me ? handlePreviewLife : undefined}
        style={{ position: "absolute", left: 0, top: playerTop }}
      />

      {/* Zone 1 (left), under Life: DON!! deck fan, bottom-aligned with the
          cost area beside it (OPT-1085) */}
      <DonDeckPile
        count={me?.donDeck.length ?? 0}
        arrivingCount={pileArrivingCounts?.get(zoneKey("don-deck"))}
        zoneKey={zoneKey("don-deck")}
        donBackUrl={me?.donBackUrl ?? null}
        style={{
          position: "absolute",
          left: 0,
          top: playerLeaderTop + SQUARE - DON_DECK_CARD_H,
        }}
      />

      {/* Zone 2: Character row */}
      {charSlotCenters.map((pos, i) => {
        const char = me?.characters[i] ?? null;
        if (!char) {
          return (
            <DroppableCharSlot
              key={`plr-c${i}`}
              slotIndex={i}
              label={`C${i + 1}`}
              activeDragType={slotDragType}
              draggedCardType={draggedHandData?.type}
              playSignalActive={playSignalActive}
              eventDropTarget={eventFieldDropActive}
              zoneKey={zoneKey(`char-${i}`)}
              style={{ position: "absolute", left: pos.left, top: playerCharTop }}
            />
          );
        }
        const isBlockerEligible = isBlockerCandidate(char);
        return (
          <PlayerFieldCard
            key={`plr-c${i}`}
            card={char}
            cardDb={cardDb}
            activeDragType={activeDragType}
            draggedCardType={draggedHandData?.type}
            playSignalActive={playSignalActive}
            canAttack={canInteract && char.state === "ACTIVE"}
            blockerSelectable={isBlockerEligible}
            blockStepDimmed={blockDimmed(char, isBlockerEligible)}
            selected={selectedBlockerId === char.instanceId}
            isAttacker={attackerInstanceId === char.instanceId}
            isDefender={defenderInstanceId === char.instanceId}
            defenderIsBlocker={defenderBlocked}
            winnerPulse={winnerPulseIds?.has(char.instanceId)}
            powerMod={powerModPulses?.get(char.instanceId)}
            effectsNegatedPulseNonce={effectsNegatedPulses?.get(char.instanceId)}
            attackRedirectedPulseNonce={attackRedirectedPulses?.get(char.instanceId)}
            counterPulse={counterPulseIds?.has(char.instanceId)}
            canActivateMain={canActivateMain}
            oncePerTurnUsed={oncePerTurnUsed}
            targetSelection={targetSelectionById?.get(char.instanceId)}
            onTargetToggle={() => onTargetToggle?.(char.instanceId)}
            // Any of your cards takes a Counter; one that is not being
            // attacked is confirmed first (OPT-1101).
            counterTarget={characterCounterTarget}
            counterDragActive={characterCounterDragActive}
            eventDropTarget={eventFieldDropActive}
            onSelect={
              isBlockerEligible
                ? () => setSelectedBlockerId(
                    selectedBlockerId === char.instanceId ? null : char.instanceId,
                  )
                : undefined
            }
            onAction={onAction}
            zoneKey={zoneKey(`char-${i}`)}
            slotIndex={i}
            boardFull={(me?.characters.filter(Boolean).length ?? 0) >= 5}
            animationDelay={refreshDelays?.get(char.instanceId)}
            donDropTarget={donDropTargetIds?.has(char.instanceId)}
            donArtUrl={me?.donArtUrl}
            givenDonDraggable={givenDonDraggable}
            givenDonSelectionById={targetSelectionById}
            onGivenDonToggle={onTargetToggle}
            donCountAdjust={donCountAdjustments?.get(char.instanceId)}
            previewDonCount={previewDonCountByCard?.get(char.instanceId)}
            entering={arrivals.has(char.instanceId)}
            arrivalPending={arrivingInstanceIds?.has(char.instanceId)}
            style={{ position: "absolute", left: pos.left, top: playerCharTop }}
          />
        );
      })}

      {/* Zone 2: Leader row — DON / LDR / STG */}
      <DonZone
        player={me}
        targetSelectionById={targetSelectionById}
        onTargetToggle={onTargetToggle}
        enableDrag={canInteract}
        giveDragState={giveDonDragState}
        zoneKey={zoneKey("don")}
        donArtUrl={me?.donArtUrl}
        arrivingDonIds={arrivingInstanceIds}
        style={{ left: zone2Left, top: playerLeaderTop, width: stgDonWidth, height: SQUARE }}
        motionDelayById={refreshDelays}
        hiddenDonIds={hiddenDonIds}
      />

      {me?.leader ? (
        <PlayerFieldCard
          card={me.leader}
          cardDb={cardDb}
          activeDragType={activeDragType}
          canAttack={canInteract && me.leader.state === "ACTIVE"}
          blockerSelectable={leaderBlockerEligible}
          blockStepDimmed={blockDimmed(me.leader, leaderBlockerEligible)}
          selected={selectedBlockerId === me.leader.instanceId}
          isAttacker={attackerInstanceId === me.leader.instanceId}
          isDefender={defenderInstanceId === me.leader.instanceId}
          defenderIsBlocker={defenderBlocked}
          winnerPulse={winnerPulseIds?.has(me.leader.instanceId)}
          powerMod={powerModPulses?.get(me.leader.instanceId)}
          effectsNegatedPulseNonce={effectsNegatedPulses?.get(me.leader.instanceId)}
          attackRedirectedPulseNonce={attackRedirectedPulses?.get(me.leader.instanceId)}
          counterTarget={leaderCounterTarget}
          eventDropTarget={eventFieldDropActive}
          counterPulse={counterPulseIds?.has(me.leader.instanceId)}
          canActivateMain={canActivateMain}
          oncePerTurnUsed={oncePerTurnUsed}
          targetSelection={targetSelectionById?.get(me.leader.instanceId)}
          onTargetToggle={() => onTargetToggle?.(me.leader.instanceId)}
          onSelect={
            leaderBlockerEligible
              ? () => setSelectedBlockerId(
                  selectedBlockerId === me.leader.instanceId
                    ? null
                    : me.leader.instanceId,
                )
              : undefined
          }
          onAction={onAction}
          zoneKey={zoneKey("leader")}
          style={{ position: "absolute", left: leaderLeft, top: playerLeaderTop }}
          animationDelay={refreshDelays?.get(me.leader.instanceId)}
          donDropTarget={donDropTargetIds?.has(me.leader.instanceId)}
          donArtUrl={me?.donArtUrl}
          givenDonDraggable={givenDonDraggable}
          givenDonSelectionById={targetSelectionById}
          onGivenDonToggle={onTargetToggle}
          donCountAdjust={donCountAdjustments?.get(me.leader.instanceId)}
          previewDonCount={previewDonCountByCard?.get(me.leader.instanceId)}
          entering={arrivals.has(me.leader.instanceId)}
          arrivalPending={arrivingInstanceIds?.has(me.leader.instanceId)}
        />
      ) : (
        <EmptySlot
          label="LDR"
          style={{ position: "absolute", left: leaderLeft, top: playerLeaderTop }}
        />
      )}

      <DroppableStageZone
        card={me?.stage ?? null}
        cardDb={cardDb}
        activeDragType={slotDragType}
        draggedCardType={draggedHandData?.type}
        playSignalActive={playSignalActive}
        eventDropTarget={eventFieldDropActive}
        canActivateMain={canActivateMain}
        oncePerTurnUsed={oncePerTurnUsed}
        targetSelection={
          me?.stage ? targetSelectionById?.get(me.stage.instanceId) : undefined
        }
        onTargetToggle={() => {
          if (me?.stage) onTargetToggle?.(me.stage.instanceId);
        }}
        onAction={onAction}
        zoneKey={zoneKey("stage")}
        arrivalPending={
          me?.stage ? arrivingInstanceIds?.has(me.stage.instanceId) : false
        }
        style={{ position: "absolute", left: zone2Right - stgDonWidth, top: playerLeaderTop, width: stgDonWidth, height: SQUARE }}
        animationDelay={me?.stage ? refreshDelays?.get(me.stage.instanceId) : undefined}
      />

      {/* Zone 3 (right): Deck + Trash */}
      <DeckPile
        count={me?.deck.length ?? 0}
        arrivingCount={pileArrivingCounts?.get(zoneKey("deck"))}
        cardDb={cardDb}
        sleeveUrl={me?.sleeveUrl}
        zoneKey={zoneKey("deck")}
        shuffleNonce={deckShuffleNonce}
        style={{
          position: "absolute",
          left: FIELD_W - SQUARE + sideCardOffsetX,
          top: playerTop,
        }}
        onClick={
          me ? () => onPreviewZone({ type: "deck", owner }) : undefined
        }
      />
      <DroppableTrashZone
        trash={me?.trash ?? []}
        cardDb={cardDb}
        onClickTrash={me && me.trash.length > 0
          ? () => onPreviewZone({ type: "trash", owner })
          : undefined}
        zoneKey={zoneKey("trash")}
        arrivingCount={pileArrivingCounts?.get(zoneKey("trash"))}
        style={{
          position: "absolute",
          left: FIELD_W - SQUARE + sideCardOffsetX,
          top: playerLeaderTop,
        }}
      />
    </>
  );
}

export const PlayerField = memo(PlayerFieldComponent);
PlayerField.displayName = "PlayerField";

function matchesBlockerFilter(
  card: CardInstance,
  cardData: CardDb[string] | undefined,
  filter: SharedTargetFilter,
  activeEffects: ReturnType<typeof useActiveEffects>,
): boolean {
  const printedPower = card.basePower ?? cardData?.power ?? 0;
  const baseCost = cardData?.cost ?? 0;
  const effectiveCost = card.effectiveCost ?? baseCost;
  const sharedCard: SharedTargetFilterCard = {
    controller: card.controller,
    cost: effectiveCost,
    baseCost,
    power: card.effectivePower ?? printedPower,
    basePower: printedPower,
    colors: cardData?.color ?? [],
    traits: cardData?.types ?? [],
    name: cardData?.name ?? card.cardId,
    nameAliases: cardNameAliases(cardData?.effectSchema),
    attributes: cardData?.attribute ?? [],
    cardType: cardData?.type ?? "Character",
    state: card.state,
    attachedDonCount: card.attachedDon.length,
    instanceId: card.instanceId,
    hasTrigger: cardData?.keywords.trigger === true,
    hasEffect: Boolean(cardData?.effectText?.trim()),
    hasBaseEffect: Boolean(cardData?.effectText?.trim()),
    hasCounter: cardData?.counter != null,
    treatsAsAllNames: false,
    treatsAsAllTraits: false,
    treatsAsAllAttributes: false,
  };

  return matchesTargetFilter(sharedCard, filter, {
    getEffectiveCost: () => effectiveCost,
    getEffectivePower: () => card.effectivePower ?? printedPower,
    hasKeyword: (_candidate, keyword) =>
      isKeywordName(keyword) &&
      hasRuntimeKeyword(
        card.instanceId,
        cardData?.keywords,
        activeEffects,
        keyword,
      ),
  });
}

function isKeywordName(
  keyword: string,
): keyword is Parameters<typeof hasRuntimeKeyword>[3] {
  return [
    "BLOCKER",
    "RUSH",
    "RUSH_CHARACTER",
    "DOUBLE_ATTACK",
    "UNBLOCKABLE",
    "BANISH",
    "TRIGGER",
  ].includes(keyword);
}
