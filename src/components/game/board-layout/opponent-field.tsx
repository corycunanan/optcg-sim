"use client";

import { memo, useCallback, useId } from "react";
import type { CardDb, PlayerState } from "@shared/game-types";
import { useFieldArrivals } from "@/hooks/use-field-arrivals";
import { isAttackTargetEligible } from "@/lib/game/client-legality";
import { Card } from "../card";
import { EmptySlot } from "./empty-slot";
import {
  SQUARE,
  SIDE_ZONE_GAP,
  LIFE_COLUMN_H,
  FIELD_H,
  FIELD_W,
} from "./constants";
import {
  zone2Left,
  zone2Right,
  oppTop,
  oppLeaderTop,
  oppCharTop,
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
import { OpponentFieldCard } from "./field-card";
import { DroppableTrashZone } from "./trash-zone";
import { ZoneRef } from "./zone-ref";
import { cn } from "@/lib/utils";
import type { TargetCardSelectionState } from "@/lib/game/target-selection";
import type { PowerModPulse } from "@/hooks/use-power-modified-pulse";

interface OpponentFieldProps {
  opp: PlayerState | null;
  playerIndex: 0 | 1;
  bottomPlayerIndex: 0 | 1;
  owner: "me" | "opp";
  cardDb: CardDb;
  activeDragType: string | null;
  /** Refresh Phase stand-up delays in seconds, by instance id (OPT-1058). */
  refreshDelays?: ReadonlyMap<string, number> | null;
  /** Returning DON!! still in flight to the cost area (OPT-1058). */
  hiddenDonIds?: ReadonlySet<string> | null;
  onPreviewZone: (preview: { type: "deck" | "trash" | "life"; owner: "me" | "opp" }) => void;
  attackerInstanceId?: string | null;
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
  /** Signed offsets merged into displayed DON count per target card
   *  (OPT-274). Negative while a DON token is in-flight so the counter
   *  doesn't increment before the token lands. */
  donCountAdjustments?: Map<string, number>;
  /** Active arrivals keyed by anchor-derived top pile zone keys. */
  pileArrivingCounts?: ReadonlyMap<string, number>;
  /** Field cards whose flight has not landed yet; they stay hidden in their
   *  slot until it does (OPT-1054). */
  arrivingInstanceIds?: ReadonlySet<string>;
  targetSelectionById?: ReadonlyMap<string, TargetCardSelectionState>;
  onTargetToggle?: (instanceId: string) => void;
}

export function getOpponentStageTabIndex(
  selection: TargetCardSelectionState | undefined,
): 0 | -1 {
  return selection ? 0 : -1;
}

function OpponentFieldComponent({
  opp,
  playerIndex,
  bottomPlayerIndex,
  owner,
  cardDb,
  activeDragType,
  refreshDelays,
  hiddenDonIds,
  onPreviewZone,
  attackerInstanceId,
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
  donCountAdjustments,
  pileArrivingCounts,
  arrivingInstanceIds,
  targetSelectionById,
  onTargetToggle,
}: OpponentFieldProps) {
  const stageDescriptionId = useId();
  const zoneKey = (zone: string) =>
    boardZoneKey(playerIndex, bottomPlayerIndex, zone);
  const oppTrash = opp?.trash ?? [];
  const stage = opp?.stage ?? null;
  const stageSelection = stage
    ? targetSelectionById?.get(stage.instanceId)
    : undefined;
  const handlePreviewLife = useCallback(
    () => onPreviewZone({ type: "life", owner }),
    [onPreviewZone, owner],
  );
  const handleStageKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (
        stage &&
        stageSelection &&
        !stageSelection.disabledReason &&
        (event.key === "Enter" || event.key === " ")
      ) {
        event.preventDefault();
        onTargetToggle?.(stage.instanceId);
      }
    },
    [onTargetToggle, stage, stageSelection],
  );

  // Detect newly-arrived cards so the summon-entry pop plays on mount
  // (OPT-274). `useFieldArrivals` compares against the previous render's
  // instanceIds and seeds empty on the first render.
  const fieldIds: string[] = [];
  if (opp?.leader) fieldIds.push(opp.leader.instanceId);
  for (const c of opp?.characters ?? []) {
    if (c) fieldIds.push(c.instanceId);
  }
  const arrivals = useFieldArrivals(fieldIds);

  return (
    <>
      {/* Zone 3 (left): Trash + Deck */}
      <DroppableTrashZone
        trash={oppTrash}
        cardDb={cardDb}
        onClickTrash={
          oppTrash.length > 0
            ? () => onPreviewZone({ type: "trash", owner })
            : undefined
        }
        zoneKey={zoneKey("trash")}
        arrivingCount={pileArrivingCounts?.get(zoneKey("trash"))}
        style={{ position: "absolute", left: sideCardOffsetX, top: oppTop }}
      />
      <DeckPile
        count={opp?.deck.length ?? 0}
        arrivingCount={pileArrivingCounts?.get(zoneKey("deck"))}
        cardDb={cardDb}
        sleeveUrl={opp?.sleeveUrl}
        zoneKey={zoneKey("deck")}
        shuffleNonce={deckShuffleNonce}
        style={{
          position: "absolute",
          left: sideCardOffsetX,
          top: oppTop + SQUARE + SIDE_ZONE_GAP,
        }}
        onClick={
          opp ? () => onPreviewZone({ type: "deck", owner }) : undefined
        }
      />

      {/* Zone 2: Leader row — STG / LDR / DON */}
      <ZoneRef zoneKey={zoneKey("stage")} style={{ position: "absolute", left: zone2Left, top: oppLeaderTop, width: stgDonWidth, height: SQUARE }} className="flex items-center justify-center rounded-md">
        {stage ? (
          <div
            data-target-selection={stageSelection ? "" : undefined}
            data-target-instance-id={stageSelection ? stage.instanceId : undefined}
            onClick={
              stageSelection && !stageSelection.disabledReason
                ? () => onTargetToggle?.(stage.instanceId)
                : undefined
            }
            onKeyDown={handleStageKeyDown}
            role={stageSelection ? "button" : "img"}
            tabIndex={getOpponentStageTabIndex(stageSelection)}
            aria-label={[
              cardDb[stage.cardId]?.name ?? stage.cardId,
              stage.state === "RESTED" ? "rested" : "active",
              stageSelection?.selected
                ? "selected"
                : stageSelection?.eligible
                  ? "eligible for selection"
                  : null,
              stageSelection?.disabledReason,
            ]
              .filter(Boolean)
              .join(". ")}
            aria-pressed={stageSelection ? !!stageSelection.selected : undefined}
            aria-disabled={stageSelection?.disabledReason ? true : undefined}
            aria-describedby={
              stageSelection?.disabledReason ? stageDescriptionId : undefined
            }
            className={cn(
              // Flex item shrink-wrapping a fixed-size `<Card>`, so the stage
              // targeting ring hugs the card and takes its corner. The zone
              // slot around it stays chrome.
              "rounded-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gb-signal-eligible",
              stageSelection?.disabledReason && "opacity-35",
              stageSelection && !stageSelection.disabledReason && "cursor-pointer",
            )}
          >
            <Card
              variant="field"
              data={{ card: stage, cardDb }}
              state={stage.state === "RESTED" ? "rest" : "active"}
              overlays={{
                highlightRing: stageSelection?.selected ? "selected" : undefined,
              }}
              interaction={{
                tooltipNotice: stageSelection?.disabledReason ?? undefined,
              }}
              motionDelay={refreshDelays?.get(stage.instanceId)}
              className={cn(
                arrivingInstanceIds?.has(stage.instanceId) && "invisible",
              )}
            />
            {stageSelection?.disabledReason && (
              <span id={stageDescriptionId} className="sr-only">
                {stageSelection.disabledReason}
              </span>
            )}
          </div>
        ) : (
          <span className="sr-only">Empty Stage slot</span>
        )}
      </ZoneRef>

      {opp?.leader ? (
        <OpponentFieldCard
          card={opp.leader}
          cardDb={cardDb}
          activeDragType={activeDragType}
          attackTargetEligible={isAttackTargetEligible("leader", opp.leader.state)}
          isAttacker={attackerInstanceId === opp.leader.instanceId}
          isDefender={defenderInstanceId === opp.leader.instanceId}
          defenderIsBlocker={defenderBlocked}
          winnerPulse={winnerPulseIds?.has(opp.leader.instanceId)}
          powerMod={powerModPulses?.get(opp.leader.instanceId)}
          effectsNegatedPulseNonce={effectsNegatedPulses?.get(opp.leader.instanceId)}
          attackRedirectedPulseNonce={attackRedirectedPulses?.get(opp.leader.instanceId)}
          counterPulse={counterPulseIds?.has(opp.leader.instanceId)}
          targetSelection={targetSelectionById?.get(opp.leader.instanceId)}
          onTargetToggle={() => onTargetToggle?.(opp.leader.instanceId)}
          zoneKey={zoneKey("leader")}
          style={{ position: "absolute", left: leaderLeft, top: oppLeaderTop }}
          animationDelay={refreshDelays?.get(opp.leader.instanceId)}
          donCountAdjust={donCountAdjustments?.get(opp.leader.instanceId)}
          entering={arrivals.has(opp.leader.instanceId)}
          arrivalPending={arrivingInstanceIds?.has(opp.leader.instanceId)}
          donArtUrl={opp.donArtUrl}
        />
      ) : (
        <EmptySlot
          label="LDR"
          style={{ position: "absolute", left: leaderLeft, top: oppLeaderTop }}
        />
      )}

      <DonZone
        player={opp}
        targetSelectionById={targetSelectionById}
        onTargetToggle={onTargetToggle}
        zoneKey={zoneKey("don")}
        donArtUrl={opp?.donArtUrl}
        arrivingDonIds={arrivingInstanceIds}
        style={{ left: zone2Right - stgDonWidth, top: oppLeaderTop, width: stgDonWidth, height: SQUARE }}
        motionDelayById={refreshDelays}
        hiddenDonIds={hiddenDonIds}
        mirrored
      />

      {/* Zone 2: Character row */}
      {charSlotCenters.map((pos, i) => {
        const char = opp?.characters[i] ?? null;
        return char ? (
          <OpponentFieldCard
            key={`opp-c${i}`}
            card={char}
            cardDb={cardDb}
            activeDragType={activeDragType}
            attackTargetEligible={isAttackTargetEligible("character", char.state)}
            isAttacker={attackerInstanceId === char.instanceId}
            isDefender={defenderInstanceId === char.instanceId}
            defenderIsBlocker={defenderBlocked}
            winnerPulse={winnerPulseIds?.has(char.instanceId)}
            powerMod={powerModPulses?.get(char.instanceId)}
            effectsNegatedPulseNonce={effectsNegatedPulses?.get(char.instanceId)}
            attackRedirectedPulseNonce={attackRedirectedPulses?.get(char.instanceId)}
            counterPulse={counterPulseIds?.has(char.instanceId)}
            targetSelection={targetSelectionById?.get(char.instanceId)}
            onTargetToggle={() => onTargetToggle?.(char.instanceId)}
            zoneKey={zoneKey(`char-${i}`)}
            style={{ position: "absolute", left: pos.left, top: oppCharTop }}
            animationDelay={refreshDelays?.get(char.instanceId)}
            donCountAdjust={donCountAdjustments?.get(char.instanceId)}
            entering={arrivals.has(char.instanceId)}
            arrivalPending={arrivingInstanceIds?.has(char.instanceId)}
            donArtUrl={opp?.donArtUrl}
          />
        ) : (
          <EmptySlot
            key={`opp-c${i}`}
            label={`C${i + 1}`}
            style={{ position: "absolute", left: pos.left, top: oppCharTop }}
          />
        );
      })}

      {/* Zone 1 (right): DON!! deck fan on top, beside the cost area and
          top-aligned with it; Life below (mirrored, OPT-1085) */}
      <DonDeckPile
        count={opp?.donDeck.length ?? 0}
        arrivingCount={pileArrivingCounts?.get(zoneKey("don-deck"))}
        zoneKey={zoneKey("don-deck")}
        mirrored
        donBackUrl={opp?.donBackUrl ?? null}
        style={{
          position: "absolute",
          left: FIELD_W - SQUARE,
          top: oppLeaderTop,
        }}
      />

      {/* Zone 1 (right): Life */}
      <LifeZone
        life={opp?.life ?? []}
        cardDb={cardDb}
        zoneKey={zoneKey("life")}
        sleeveUrl={opp?.sleeveUrl}
        arrivingCount={pileArrivingCounts?.get(zoneKey("life"))}
        triggerPulse={lifeTriggerPulse}
        damagePulseNonce={lifeDamagePulseNonce}
        scryPulseNonce={lifeScriedPulseNonce}
        onInspect={opp ? handlePreviewLife : undefined}
        mirrored
        style={{
          position: "absolute",
          left: FIELD_W - SQUARE,
          top: oppTop + FIELD_H - LIFE_COLUMN_H,
        }}
      />
    </>
  );
}

export const OpponentField = memo(OpponentFieldComponent);
OpponentField.displayName = "OpponentField";
