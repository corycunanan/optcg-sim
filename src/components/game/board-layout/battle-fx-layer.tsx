"use client";

import React from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import { useDndMonitor, type DragMoveEvent } from "@dnd-kit/core";
import type { GameEvent, TurnState } from "@shared/game-types";
import { useZonePosition } from "@/contexts/zone-position-context";
import { motionTime } from "@/lib/animation-speed";
import { buildEventTimeline } from "@/lib/game/event-timeline";
import {
  ARROW_FADE_MS,
  ARROW_FLOW_MS,
  ARROW_STRIKE_FLOW_MS,
  BURST_AFTER_SLASH_MS,
  BURST_LINES_MS,
  BURST_RING2_DELAY_MS,
  BURST_RING2_MS,
  BURST_RING_MS,
  CHEVRON_COUNT,
  CHEVRON_GLOW_BLUR,
  CHEVRON_POINTS,
  CHEVRON_STROKE_WIDTH,
  FLASH_KEYFRAMES,
  FLASH_MS,
  GLOW_AIM,
  GLOW_DECLARED,
  GLOW_STRIKE,
  LUNGE_MS,
  REDIRECT_SWING_MS,
  SHAKE_KEYFRAMES,
  SHAKE_MS,
  SLASH_AT_MS,
  SLASH_EASE,
  SLASH_MS,
  SLASH_STROKES,
  SLASH_VIEWBOX,
  boxArrow,
  burstLines,
  chevronPose,
  easeOutCubic,
  fxScale,
  isStrikeAnchor,
  lerpBox,
  lungeKeyframes,
  pointerArrow,
  slashBox,
  strikeCombatants,
  type ArrowCurve,
  type FxBox,
} from "@/lib/game/battle-fx";
import { getPortalContainer } from "../scaled-board";
import { cardFootprint } from "./card-animation-layer";

/**
 * Battle effects layer (OPT-1172, OPT-1173, OPT-1174): the chevron attack
 * arrow while a player aims, through the battle and into the strike, then
 * the strike itself (the attacker's lunge, the slash and the hit burst).
 *
 * The arrow draws in an SVG over the board, under the prompt modals; the
 * slash and burst draw above the card flight layer, so a K.O.'d defender's
 * ghost takes the hit. Both update imperatively from one animation frame
 * loop: React renders the shapes once and the loop moves them.
 */

interface BattleFxLayerProps {
  eventLog: GameEvent[];
  battle: TurnState["battle"] | null;
  boardScale: number;
  restedInstanceIds: ReadonlySet<string>;
}

type ArrowTarget =
  | { kind: "card"; instanceId: string }
  | { kind: "point"; x: number; y: number };

interface ArrowState {
  attackerId: string;
  target: ArrowTarget;
  locked: boolean;
  glowOn: number;
  flowMs: number;
  alpha: number;
  /** While the arrow swings to a new target (a Blocker), the box it left. */
  swing: { from: FxBox; startedAt: number; durationMs: number } | null;
  fade: { startedAt: number; durationMs: number } | null;
  battleId: string | null;
  /** A dropped attack waits for the server's battle; dropped if none comes. */
  pendingUntil: number | null;
  /** Last drawn curve, in viewport coordinates. */
  curve: ArrowCurve | null;
  k: number;
}

interface StrikeHit {
  id: number;
  defender: FxBox;
  k: number;
  angleOffset: number;
}

/** A dropped attack keeps its arrow this long while the server replies. */
const PENDING_DECLARE_MS = 2500;

function pointerOf(event: Event | null): { x: number; y: number } | null {
  if (!event) return null;
  if ("touches" in event) {
    const touch = (event as TouchEvent).touches[0] ?? (event as TouchEvent).changedTouches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }
  if ("clientX" in event) {
    const e = event as MouseEvent;
    return { x: e.clientX, y: e.clientY };
  }
  return null;
}

export default function BattleFxLayer({
  eventLog,
  battle,
  boardScale,
  restedInstanceIds,
}: BattleFxLayerProps) {
  const reducedMotion = !!useReducedMotion();
  const zones = useZonePosition();
  const svgRef = React.useRef<SVGSVGElement>(null);
  const groupRef = React.useRef<SVGGElement>(null);
  const chevronRefs = React.useRef<Array<SVGPolygonElement | null>>([]);
  const glowRefs = React.useRef<Array<SVGPolygonElement | null>>([]);
  const blurRef = React.useRef<SVGFEGaussianBlurElement>(null);
  const arrowRef = React.useRef<ArrowState | null>(null);
  const frameRef = React.useRef<number | null>(null);
  const flowPhaseRef = React.useRef(0);
  const lastFrameRef = React.useRef(0);
  const restedRef = React.useRef(restedInstanceIds);
  const scaleRef = React.useRef(boardScale);
  const reducedRef = React.useRef(reducedMotion);
  const lastBattleRef = React.useRef<TurnState["battle"] | null>(null);
  const struckBattlesRef = React.useRef<Set<string>>(new Set());
  const strikePendingRef = React.useRef(false);
  const timersRef = React.useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const lastTimestampRef = React.useRef<number | null>(null);
  const dragStartRef = React.useRef<{ x: number; y: number } | null>(null);
  const hitIdRef = React.useRef(0);
  const [hits, setHits] = React.useState<StrikeHit[]>([]);

  React.useEffect(() => {
    restedRef.current = restedInstanceIds;
    scaleRef.current = boardScale;
    reducedRef.current = reducedMotion;
  }, [restedInstanceIds, boardScale, reducedMotion]);

  const later = React.useCallback((ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timersRef.current.delete(timer);
      run();
    }, ms);
    timersRef.current.add(timer);
  }, []);

  /** A card's visible box in viewport coordinates. */
  const cardBox = React.useCallback(
    (instanceId: string): FxBox | null => {
      const zone = zones.getCardZone(instanceId);
      const rect = zone ? zones.getRect(zone) : null;
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;
      return cardFootprint(
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        restedRef.current.has(instanceId),
        scaleRef.current
      );
    },
    [zones]
  );

  const cardElement = React.useCallback(
    (instanceId: string): HTMLElement | null => {
      // A K.O.'d defender has left the board; its ghost stands in its slot.
      const ghost =
        typeof document !== "undefined"
          ? document.querySelector<HTMLElement>(
              `[data-fx-card="${CSS.escape(instanceId)}"]`
            )
          : null;
      if (ghost) return ghost;
      const zone = zones.getCardZone(instanceId);
      return zone ? (zones.getElement?.(zone) ?? null) : null;
    },
    [zones]
  );

  const draw = React.useCallback(
    (now: number) => {
      const arrow = arrowRef.current;
      const svg = svgRef.current;
      const group = groupRef.current;
      if (!svg || !group) return false;
      if (!arrow) {
        group.setAttribute("visibility", "hidden");
        return false;
      }
      if (arrow.pendingUntil !== null && now > arrow.pendingUntil && !arrow.fade) {
        arrow.fade = { startedAt: now, durationMs: motionTime(ARROW_FADE_MS) };
      }
      let alpha = arrow.alpha;
      if (arrow.fade) {
        const t = Math.min(1, (now - arrow.fade.startedAt) / arrow.fade.durationMs);
        alpha *= 1 - t;
        if (t >= 1) {
          arrowRef.current = null;
          group.setAttribute("visibility", "hidden");
          return false;
        }
      }
      const from = cardBox(arrow.attackerId);
      let curve: ArrowCurve | null = arrow.curve;
      if (from) {
        arrow.k = fxScale(from);
        const target = arrow.target;
        if (target.kind === "point") {
          curve = pointerArrow(from, target.x, target.y);
        } else {
          let to = cardBox(target.instanceId);
          if (to && arrow.swing) {
            const t = Math.min(
              1,
              (now - arrow.swing.startedAt) / arrow.swing.durationMs
            );
            to = lerpBox(arrow.swing.from, to, easeOutCubic(t));
            if (t >= 1) arrow.swing = null;
          }
          if (to) curve = boxArrow(from, to);
        }
      }
      if (!curve) {
        group.setAttribute("visibility", "hidden");
        return true;
      }
      arrow.curve = curve;
      // Curves are in viewport coordinates; the SVG sits over the board.
      const origin = svg.getBoundingClientRect();
      group.setAttribute(
        "transform",
        `translate(${(-origin.left).toFixed(2)},${(-origin.top).toFixed(2)})`
      );
      // Flow: one chevron's trip every `flowMs`. Kept continuous when the
      // period changes for the strike.
      const dt = lastFrameRef.current ? now - lastFrameRef.current : 0;
      lastFrameRef.current = now;
      if (!reducedRef.current) {
        flowPhaseRef.current = (flowPhaseRef.current + dt / arrow.flowMs) % 1;
      }
      const phase = reducedRef.current ? 0.5 : flowPhaseRef.current;
      const k = arrow.k;
      group.setAttribute("visibility", "visible");
      group.setAttribute("data-locked", arrow.locked ? "true" : "false");
      blurRef.current?.setAttribute("stdDeviation", String(CHEVRON_GLOW_BLUR * k));
      for (let j = 0; j < CHEVRON_COUNT; j++) {
        const pose = chevronPose(curve, j, phase, alpha);
        const transform = `translate(${pose.x.toFixed(2)},${pose.y.toFixed(2)}) rotate(${pose.angle.toFixed(2)}) scale(${(pose.scale * k).toFixed(4)})`;
        const chevron = chevronRefs.current[j];
        const glow = glowRefs.current[j];
        chevron?.setAttribute("transform", transform);
        chevron?.setAttribute("opacity", pose.opacity.toFixed(3));
        glow?.setAttribute("transform", transform);
        glow?.setAttribute("opacity", (pose.opacity * arrow.glowOn * 0.8).toFixed(3));
      }
      return true;
    },
    [cardBox]
  );

  const ensureLoop = React.useCallback(() => {
    if (frameRef.current !== null) return;
    lastFrameRef.current = 0;
    const tick = (now: number) => {
      const alive = draw(now);
      frameRef.current = alive ? requestAnimationFrame(tick) : null;
    };
    frameRef.current = requestAnimationFrame(tick);
  }, [draw]);

  const showArrow = React.useCallback(
    (next: Omit<ArrowState, "curve" | "k" | "alpha" | "fade" | "swing" | "pendingUntil"> &
      Partial<Pick<ArrowState, "pendingUntil">>) => {
      const previous = arrowRef.current;
      arrowRef.current = {
        ...next,
        alpha: 1,
        fade: null,
        swing: null,
        pendingUntil: next.pendingUntil ?? null,
        curve: previous?.curve ?? null,
        k: previous?.k ?? 1,
      };
      ensureLoop();
    },
    [ensureLoop]
  );

  const fadeArrow = React.useCallback(
    (ms = ARROW_FADE_MS) => {
      const arrow = arrowRef.current;
      if (!arrow || arrow.fade) return;
      arrow.fade = { startedAt: performance.now(), durationMs: motionTime(ms) };
      ensureLoop();
    },
    [ensureLoop]
  );

  // ── Aiming (OPT-1173): the arrow follows the held attacker ─────────────
  const aimAt = React.useCallback(
    (event: DragMoveEvent) => {
      const data = event.active.data.current as
        | { type?: string; card?: { instanceId: string } }
        | undefined;
      if (data?.type !== "attacker" || !data.card) return;
      const overData = event.over?.data.current as
        | { type?: string; targetInstanceId?: string }
        | undefined;
      const start = dragStartRef.current;
      const translated = event.active.rect.current.translated;
      const point = start
        ? { x: start.x + event.delta.x, y: start.y + event.delta.y }
        : translated
          ? {
              x: translated.left + translated.width / 2,
              y: translated.top + translated.height / 2,
            }
          : null;
      const onTarget =
        overData?.type === "attack-target" && overData.targetInstanceId
          ? overData.targetInstanceId
          : null;
      const arrow = arrowRef.current;
      const target: ArrowTarget | null = onTarget
        ? { kind: "card", instanceId: onTarget }
        : point
          ? { kind: "point", x: point.x, y: point.y }
          : null;
      if (!target) return;
      if (arrow && arrow.attackerId === data.card.instanceId && !arrow.fade) {
        arrow.target = target;
        arrow.locked = !!onTarget;
        return;
      }
      showArrow({
        attackerId: data.card.instanceId,
        target,
        locked: !!onTarget,
        glowOn: GLOW_AIM,
        flowMs: motionTime(ARROW_FLOW_MS),
        battleId: null,
      });
    },
    [showArrow]
  );

  useDndMonitor({
    onDragStart(event) {
      const data = event.active.data.current as { type?: string } | undefined;
      if (data?.type !== "attacker") return;
      dragStartRef.current = pointerOf(event.activatorEvent);
    },
    onDragMove: aimAt,
    onDragOver: aimAt,
    onDragEnd(event) {
      const data = event.active.data.current as
        | { type?: string; card?: { instanceId: string } }
        | undefined;
      if (data?.type !== "attacker") return;
      dragStartRef.current = null;
      const overData = event.over?.data.current as
        | { type?: string; targetInstanceId?: string }
        | undefined;
      const arrow = arrowRef.current;
      if (
        arrow &&
        overData?.type === "attack-target" &&
        overData.targetInstanceId
      ) {
        // Locked on the target until the battle arrives (or never does).
        arrow.target = { kind: "card", instanceId: overData.targetInstanceId };
        arrow.locked = true;
        arrow.pendingUntil = performance.now() + PENDING_DECLARE_MS;
        return;
      }
      fadeArrow();
    },
    onDragCancel(event) {
      const data = event.active.data.current as { type?: string } | undefined;
      if (data?.type !== "attacker") return;
      dragStartRef.current = null;
      fadeArrow();
    },
  });

  // ── The strike (OPT-1174) ──────────────────────────────────────────────
  const strike = React.useCallback(
    (attackerId: string, defenderId: string, battleId: string | null) => {
      strikePendingRef.current = false;
      if (battleId) struckBattlesRef.current.add(battleId);
      const defenderEl = cardElement(defenderId);
      if (reducedRef.current) {
        fadeArrow(100);
        defenderEl?.animate([...FLASH_KEYFRAMES], { duration: 100, composite: "add" });
        return;
      }
      const attacker = cardBox(attackerId);
      const defender = cardBox(defenderId) ?? (defenderEl ? toBox(defenderEl.getBoundingClientRect()) : null);
      const arrow = arrowRef.current;
      if (arrow) {
        arrow.flowMs = motionTime(ARROW_STRIKE_FLOW_MS);
        arrow.glowOn = GLOW_STRIKE;
        arrow.locked = true;
        arrow.pendingUntil = null;
      }
      const curve =
        attacker && defender ? boxArrow(attacker, defender) : (arrow?.curve ?? null);
      const attackerEl = cardElement(attackerId);
      if (attackerEl && curve) {
        attackerEl.animate(lungeKeyframes(curve, scaleRef.current), {
          duration: motionTime(LUNGE_MS),
          easing: "linear",
        });
      }
      later(motionTime(SLASH_AT_MS), () => {
        fadeArrow(ARROW_FADE_MS);
        if (!defender) return;
        const id = ++hitIdRef.current;
        const k = fxScale(defender);
        setHits((current) => [
          ...current,
          {
            id,
            defender,
            k,
            angleOffset: Math.random() * 30,
          },
        ]);
        later(motionTime(BURST_AFTER_SLASH_MS), () => {
          const el = cardElement(defenderId);
          el?.animate([...SHAKE_KEYFRAMES], {
            duration: motionTime(SHAKE_MS),
            easing: "ease-out",
          });
          // Added to the card's own filter, so a dimmed rested card keeps
          // its dimming under the flash.
          el?.animate([...FLASH_KEYFRAMES], {
            duration: motionTime(FLASH_MS),
            composite: "add",
          });
        });
        later(motionTime(SLASH_MS + BURST_AFTER_SLASH_MS + BURST_RING2_DELAY_MS + BURST_RING2_MS), () =>
          setHits((current) => current.filter((hit) => hit.id !== id))
        );
      });
    },
    [cardBox, cardElement, fadeArrow, later]
  );

  // ── Events and battle state ────────────────────────────────────────────
  React.useLayoutEffect(() => {
    const latest = eventLog.at(-1)?.timestamp ?? -1;
    if (lastTimestampRef.current === null) {
      lastTimestampRef.current = latest;
    } else {
      const since = lastTimestampRef.current;
      const newEvents = eventLog.filter((event) => event.timestamp > since);
      lastTimestampRef.current = Math.max(since, latest);
      const anchor = newEvents.find(isStrikeAnchor);
      if (anchor) {
        const timeline = buildEventTimeline(newEvents, { reducedMotion });
        const last = lastBattleRef.current;
        const named = strikeCombatants(anchor);
        const attackerId = named.attackerInstanceId ?? last?.attackerInstanceId ?? null;
        const defenderId =
          anchor.type === "DAMAGE_DEALT"
            ? (last?.targetInstanceId ?? null)
            : (named.targetInstanceId ?? last?.targetInstanceId ?? null);
        if (attackerId && defenderId) {
          strikePendingRef.current = true;
          const battleId =
            last && last.attackerInstanceId === attackerId ? last.battleId : null;
          later(timeline.strikeAtMs ?? 0, () =>
            strike(attackerId, defenderId, battleId)
          );
        }
      }
    }

    if (battle) {
      lastBattleRef.current = battle;
      if (struckBattlesRef.current.has(battle.battleId)) return;
      const arrow = arrowRef.current;
      const sameBattle =
        arrow &&
        !arrow.fade &&
        arrow.attackerId === battle.attackerInstanceId &&
        (arrow.battleId === battle.battleId || arrow.battleId === null);
      if (sameBattle) {
        const current =
          arrow.target.kind === "card" ? arrow.target.instanceId : null;
        if (current && current !== battle.targetInstanceId && arrow.battleId) {
          // A Blocker (or a redirect effect) took the attack: swing to it.
          const from = cardBox(current);
          if (from && !reducedRef.current) {
            arrow.swing = {
              from,
              startedAt: performance.now(),
              durationMs: motionTime(REDIRECT_SWING_MS),
            };
          }
        }
        arrow.target = { kind: "card", instanceId: battle.targetInstanceId };
        arrow.locked = true;
        arrow.battleId = battle.battleId;
        arrow.pendingUntil = null;
        if (!strikePendingRef.current) arrow.glowOn = GLOW_DECLARED;
        ensureLoop();
        return;
      }
      showArrow({
        attackerId: battle.attackerInstanceId,
        target: { kind: "card", instanceId: battle.targetInstanceId },
        locked: true,
        glowOn: GLOW_DECLARED,
        flowMs: motionTime(ARROW_FLOW_MS),
        battleId: battle.battleId,
      });
      return;
    }
    // The battle is over. A strike still to play keeps the arrow; otherwise
    // it fades (the attack did not connect, or the battle was aborted).
    const arrow = arrowRef.current;
    if (arrow && arrow.battleId !== null && !strikePendingRef.current) {
      fadeArrow();
    }
  }, [eventLog, battle, reducedMotion, cardBox, ensureLoop, fadeArrow, later, showArrow, strike]);

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, []);

  const container = getPortalContainer();
  const hitLayer = (
    <div
      aria-hidden="true"
      data-testid="battle-fx-hits"
      className="pointer-events-none fixed inset-0 z-[10000] overflow-hidden"
    >
      {hits.map((hit) => (
        <StrikeHitFx key={hit.id} hit={hit} />
      ))}
    </div>
  );

  return (
    <>
      <svg
        ref={svgRef}
        aria-hidden="true"
        data-testid="battle-arrow"
        className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
      >
        <defs>
          <filter id="battle-arrow-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur ref={blurRef} stdDeviation={CHEVRON_GLOW_BLUR} />
          </filter>
        </defs>
        <g
          ref={groupRef}
          visibility="hidden"
          data-locked="false"
          className="fill-gb-fx-arrow-aim data-[locked=true]:fill-gb-fx-arrow-lock"
        >
          {Array.from({ length: CHEVRON_COUNT }, (_, j) => (
            <polygon
              key={`glow-${j}`}
              ref={(node) => {
                glowRefs.current[j] = node;
              }}
              points={CHEVRON_POINTS}
              filter="url(#battle-arrow-glow)"
              opacity={0}
            />
          ))}
          {Array.from({ length: CHEVRON_COUNT }, (_, j) => (
            <polygon
              key={`chevron-${j}`}
              ref={(node) => {
                chevronRefs.current[j] = node;
              }}
              points={CHEVRON_POINTS}
              className="stroke-gb-fx-arrow-edge"
              strokeWidth={CHEVRON_STROKE_WIDTH}
              opacity={0}
            />
          ))}
        </g>
      </svg>
      {hits.length > 0 && (container ? createPortal(hitLayer, container) : hitLayer)}
    </>
  );
}

function toBox(rect: DOMRect): FxBox {
  return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
}

const CUBIC_OUT = [0.33, 1, 0.68, 1] as const;
const QUAD_OUT = [0.5, 1, 0.89, 1] as const;
const BURST_TONES = [
  "stroke-gb-fx-burst-a",
  "stroke-gb-fx-burst-b",
  "stroke-gb-fx-burst-c",
] as const;

/** The slash and hit burst on one defender (the mock's `slashOn`/`hitOn`). */
function StrikeHitFx({ hit }: { hit: StrikeHit }) {
  const { defender, k } = hit;
  const w = Math.min(defender.w, defender.h);
  const cx = defender.x + defender.w / 2;
  const cy = defender.y + defender.h / 2;
  const slash = slashBox(defender);
  const burstDelay = motionTime(BURST_AFTER_SLASH_MS) / 1000;
  const lines = burstLines(w, k, hit.angleOffset);
  const reach = w * 1.1 + 24 * k;
  const s = (ms: number) => motionTime(ms) / 1000;
  return (
    <>
      <svg
        className="absolute overflow-visible"
        viewBox={`0 0 ${SLASH_VIEWBOX.w} ${SLASH_VIEWBOX.h}`}
        preserveAspectRatio="none"
        style={{ left: slash.x, top: slash.y, width: slash.w, height: slash.h }}
      >
        {SLASH_STROKES.map((stroke) =>
          (["glow", "core"] as const).map((layer) => (
            <motion.path
              key={`${stroke.d}-${layer}`}
              d={stroke.d}
              fill="none"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="1 1"
              className={
                layer === "core"
                  ? "stroke-gb-fx-slash-core"
                  : stroke.tone === "a"
                    ? "stroke-gb-fx-slash-glow-a"
                    : "stroke-gb-fx-slash-glow-b"
              }
              strokeWidth={layer === "core" ? stroke.coreWidth : stroke.glowWidth}
              initial={{ strokeDashoffset: 1, opacity: 1 }}
              animate={{ strokeDashoffset: [1, 0, -1], opacity: [1, 1, 0] }}
              transition={{
                duration: s(SLASH_MS),
                delay: s(stroke.delayMs),
                ease: [...SLASH_EASE],
                times: [0, 0.45, 1],
              }}
            />
          ))
        )}
      </svg>
      <svg
        className="absolute overflow-visible"
        style={{ left: cx - reach, top: cy - reach, width: reach * 2, height: reach * 2 }}
        viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`}
      >
        {lines.map((line, i) => (
          <g key={i} transform={`rotate(${line.angle})`}>
            <motion.line
              className={BURST_TONES[line.tone]}
              strokeLinecap="round"
              initial={{
                x1: line.r0 - line.len0,
                x2: line.r0 + line.len0,
                strokeWidth: line.width0,
              }}
              animate={{
                x1: line.r1 - line.len1,
                x2: line.r1 + line.len1,
                strokeWidth: line.width1,
              }}
              y1={0}
              y2={0}
              transition={{ duration: s(BURST_LINES_MS), delay: burstDelay, ease: [...CUBIC_OUT] }}
            />
          </g>
        ))}
        <motion.circle
          fill="none"
          className="stroke-gb-fx-burst-b"
          initial={{ r: w * 0.2, strokeWidth: 14 * k, opacity: 0 }}
          animate={{ r: w * 0.95, strokeWidth: 0, opacity: [0.9, 0] }}
          transition={{ duration: s(BURST_RING_MS), delay: burstDelay, ease: [...QUAD_OUT] }}
        />
        <motion.circle
          fill="none"
          className="stroke-gb-fx-burst-a"
          initial={{ r: 0, strokeWidth: 8 * k, opacity: 0 }}
          animate={{ r: w * 0.7, strokeWidth: 0, opacity: [1, 1] }}
          transition={{
            duration: s(BURST_RING2_MS),
            delay: burstDelay + s(BURST_RING2_DELAY_MS),
            ease: [...QUAD_OUT],
          }}
        />
      </svg>
    </>
  );
}
