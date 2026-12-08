"use client";

import React, { useId, useLayoutEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  usePresence,
  useReducedMotion,
  type MotionValue,
} from "motion/react";
import { Check, Trash2 } from "lucide-react";
import type { CardDb } from "@shared/game-types";
import { cn } from "@/lib/utils";
import { EffectText } from "@/components/cards/effect-text";
import { usePressAndHold } from "@/hooks/use-press-and-hold";
import type {
  EffectRow as EffectRowModel,
  EffectRowEffect,
  EffectRowTile,
} from "@/lib/game/trigger-order";
import { flightPose } from "@/lib/game/card-motion";
import { cardTravel } from "@/lib/motion";
import { CardFront } from "../card/card-front";
import { motionTime } from "@/lib/animation-speed";

/** Tile size and gap in board px (1920 frame), Prompt Spec §6.5. */
export const EFFECT_TILE_W = 190;
export const EFFECT_TILE_H = 266;
const TILE_GAP = 30;
/** The real card flies out to the row in 380 ms and home in 300 ms (§6.5),
 * with a 60 ms stagger between tiles. */
const FLY_OUT_S = 0.38;
const FLY_HOME_S = 0.3;
const STAGGER_S = 0.06;
/** The tiles fly the shared card path (OPT-1131): arc, lean toward the
 * travel direction and the small peak growth, on the flight ease. The arc
 * cap is the prototype's: 40 board px out, 30 home. */
const ARC_OUT_PX = 40;
const ARC_HOME_PX = 30;

export interface EffectRowProps {
  /** Null when no row is shown; tiles still out fly home. */
  row: EffectRowModel | null;
  cardDb: CardDb;
  /** Board-space y of the center line the row sits on. */
  top: number;
  selectedChoiceId: string | null;
  pinnedKey: string | null;
  /** The row is shown while a picked effect resolves: nothing is clickable. */
  inert?: boolean;
  onChooseEffect: (effect: EffectRowEffect) => void;
  onPin: (key: string | null) => void;
  /** Where a tile's card sits on the board right now (viewport rect), so it
   * can fly out of, and back to, its own slot or pile. */
  sourceRect: (tile: EffectRowTile) => DOMRect | null;
  /** A tile's card left its slot (it is hidden there until it is back). */
  onDepart: (tile: EffectRowTile) => void;
  /** A tile's card landed back in its slot. */
  onReturn: (tile: EffectRowTile) => void;
}

/**
 * "Activate an effect?" row (Prompt Spec §6.5): one tile per source card in
 * the board center, each the card itself at 190 × 266 board px. Rendered
 * inside the scaled board; the caller unmounts it for "Look at board", and
 * every tile then flies home.
 */
export function EffectRow({
  row,
  cardDb,
  top,
  selectedChoiceId,
  pinnedKey,
  inert = false,
  onChooseEffect,
  onPin,
  sourceRect,
  onDepart,
  onReturn,
}: EffectRowProps) {
  const tiles = row?.tiles ?? [];
  return (
    <>
      <AnimatePresence>
        {row && (
          <motion.div
            key="scrim"
            aria-hidden="true"
            className="bg-gb-board-dark/60 pointer-events-auto absolute inset-0 z-40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionTime(0.18), ease: "easeOut" }}
            data-testid="effect-row-scrim"
          />
        )}
      </AnimatePresence>
      <div
        role={row ? "group" : undefined}
        aria-label={row ? (row.eventLabel ?? "Effects to activate") : undefined}
        className="pointer-events-none absolute inset-x-0 z-40 flex justify-center"
        style={{ top: top - EFFECT_TILE_H / 2, gap: TILE_GAP }}
        data-testid="effect-row"
      >
        <AnimatePresence>
          {tiles.map((tile, index) => (
            <EffectTile
              key={tile.key}
              tile={tile}
              index={index}
              cardDb={cardDb}
              selectedChoiceId={selectedChoiceId}
              pinned={pinnedKey === tile.key}
              inert={inert}
              onChooseEffect={onChooseEffect}
              onPin={onPin}
              sourceRect={sourceRect}
              onDepart={onDepart}
              onReturn={onReturn}
            />
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}

interface EffectTileProps {
  tile: EffectRowTile;
  index: number;
  cardDb: CardDb;
  selectedChoiceId: string | null;
  pinned: boolean;
  inert: boolean;
  onChooseEffect: (effect: EffectRowEffect) => void;
  onPin: (key: string | null) => void;
  sourceRect: (tile: EffectRowTile) => DOMRect | null;
  onDepart: (tile: EffectRowTile) => void;
  onReturn: (tile: EffectRowTile) => void;
}

interface Flight {
  x: MotionValue<number>;
  y: MotionValue<number>;
  scale: MotionValue<number>;
  rotate: MotionValue<number>;
}

/** Offset (in board px) and scale that put the tile over `rect`. The
 * tile's resting center is its measured center minus its current flight
 * offset; scaling is about the center, so it does not move it. */
function offsetTo(el: HTMLElement, flight: Flight, rect: DOMRect | null) {
  if (!rect || rect.width === 0) return null;
  const own = el.getBoundingClientRect();
  const scale = flight.scale.get() || 1;
  const px = own.width / (EFFECT_TILE_W * scale) || 1;
  const restCx = own.left + own.width / 2 - flight.x.get() * px;
  const restCy = own.top + own.height / 2 - flight.y.get() * px;
  return {
    x: (rect.left + rect.width / 2 - restCx) / px,
    y: (rect.top + rect.height / 2 - restCy) / px,
    scale: rect.width / (EFFECT_TILE_W * px),
  };
}

function flyTo(
  flight: Flight,
  to: { x: number; y: number; scale: number },
  options: { duration: number; delay?: number; arcMaxPx: number }
) {
  const from = {
    x: flight.x.get(),
    y: flight.y.get(),
    scale: flight.scale.get(),
  };
  const apply = (p: number) => {
    // Offsets are in board px, so the arc cap reads in board px too.
    const pose = flightPose(p, from, to, undefined, false, {
      arcMaxPx: options.arcMaxPx,
    });
    flight.x.set(pose.x);
    flight.y.set(pose.y);
    flight.rotate.set(pose.rotate);
    flight.scale.set((from.scale + (to.scale - from.scale) * p) * pose.scale);
  };
  return animate(0, 1, {
    duration: options.duration,
    delay: options.delay,
    ease: cardTravel.ease,
    onUpdate: apply,
    onComplete: () => apply(1),
  });
}

function EffectTile({
  tile,
  index,
  cardDb,
  selectedChoiceId,
  pinned,
  inert,
  onChooseEffect,
  onPin,
  sourceRect,
  onDepart,
  onReturn,
}: EffectTileProps) {
  const flightRef = useRef<HTMLDivElement>(null);
  const flight: Flight = {
    x: useMotionValue(0),
    y: useMotionValue(0),
    scale: useMotionValue(1),
    rotate: useMotionValue(0),
  };
  const flightRefValues = useRef(flight);
  const [isPresent, safeToRemove] = usePresence();
  const reducedMotion = useReducedMotion();
  const tooltipId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [held, setHeld] = useState(false);
  const hold = usePressAndHold(() => setHeld(true));
  const data = cardDb[tile.cardId] ?? null;
  const single = tile.pending.length === 1 ? tile.pending[0] : null;
  const selected = tile.pending.some(
    (effect) => effect.choiceId === selectedChoiceId
  );
  const showTooltip = pinned || hovered || focused || held;

  // Fly out of the card's own slot on mount (§6.5).
  const latest = useRef({ tile, sourceRect, onDepart, onReturn });
  useLayoutEffect(() => {
    latest.current = { tile, sourceRect, onDepart, onReturn };
  });
  useLayoutEffect(() => {
    const el = flightRef.current;
    if (!el) return;
    const { tile: t, sourceRect: rectOf, onDepart: depart } = latest.current;
    depart(t);
    const values = flightRefValues.current;
    const from = offsetTo(el, values, rectOf(t));
    if (!from || reducedMotion) return;
    values.x.set(from.x);
    values.y.set(from.y);
    values.scale.set(from.scale);
    void flyTo(
      values,
      { x: 0, y: 0, scale: 1 },
      {
        duration: motionTime(FLY_OUT_S),
        delay: motionTime(index * STAGGER_S),
        arcMaxPx: ARC_OUT_PX,
      }
    );
    // Mount only: a tile flies out once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fly home when the tile leaves the row, then hand the slot its card back.
  useLayoutEffect(() => {
    if (isPresent) return;
    const el = flightRef.current;
    const { tile: t, sourceRect: rectOf, onReturn: land } = latest.current;
    const finish = () => {
      land(t);
      safeToRemove?.();
    };
    if (!el || reducedMotion) {
      finish();
      return;
    }
    const values = flightRefValues.current;
    const to = offsetTo(el, values, rectOf(t));
    if (!to) {
      finish();
      return;
    }
    flyTo(values, to, {
      duration: motionTime(FLY_HOME_S),
      arcMaxPx: ARC_HOME_PX,
    }).then(
      finish,
      finish
    );
  }, [isPresent, reducedMotion, safeToRemove]);

  const activate = () => {
    if (inert) return;
    if (single) {
      onChooseEffect(single);
      return;
    }
    // A card that fired 2+ effects pins its tooltip; the line is the pick.
    onPin(pinned ? null : tile.key);
  };

  const label = [
    data?.name ?? tile.cardId,
    tile.required ? "Required" : null,
    tile.zoneBadge ?? null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <motion.div
      ref={flightRef}
      className="pointer-events-auto relative shrink-0"
      style={{
        width: EFFECT_TILE_W,
        height: EFFECT_TILE_H,
        x: flight.x,
        y: flight.y,
        scale: flight.scale,
        rotate: flight.rotate,
      }}
      data-testid="effect-tile"
      data-tile-key={tile.key}
    >
      {tile.zoneBadge && (
        <span className="bg-gb-surface-info text-gb-text-bright border-gb-border-strong absolute bottom-full left-1/2 mb-2 inline-flex -translate-x-1/2 items-center gap-1 rounded border px-2 py-1 text-base font-semibold whitespace-nowrap">
          {tile.zone === "TRASH" && (
            <Trash2 aria-hidden="true" className="size-4" />
          )}
          {tile.zoneBadge}
        </span>
      )}
      <button
        type="button"
        aria-label={label}
        aria-pressed={single?.hasCost ? selected : undefined}
        aria-expanded={single ? undefined : pinned}
        aria-describedby={tooltipId}
        aria-disabled={inert || undefined}
        data-state={selected ? "selected" : "eligible"}
        onClick={activate}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={(event) => {
          setHovered(false);
          setHeld(false);
          hold.onPointerLeave(event);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setHeld(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && pinned) {
            event.preventDefault();
            onPin(null);
          }
        }}
        onPointerDown={hold.onPointerDown}
        onPointerMove={hold.onPointerMove}
        onPointerUp={hold.onPointerUp}
        onPointerCancel={hold.onPointerCancel}
        onClickCapture={hold.onClickCapture}
        onContextMenuCapture={hold.onContextMenuCapture}
        className={cn(
          "focus-visible:ring-gb-accent-blue relative block size-full rounded-md transition-[transform,box-shadow] duration-150 ease-out outline-none focus-visible:ring-4",
          !inert && "cursor-pointer hover:-translate-y-2",
          selected
            ? "ring-gb-signal-selected ring-4"
            : "ring-gb-signal-eligible ring-2"
        )}
      >
        <CardFront data={data} fallbackLabel={tile.cardId} />
        {tile.required && (
          <span className="bg-gb-accent-amber text-gb-board-dark absolute inset-x-0 bottom-0 py-1 text-center text-base font-bold">
            Required
          </span>
        )}
        {selected && (
          <span
            aria-hidden="true"
            className="bg-gb-signal-selected text-gb-board-dark absolute top-2 right-2 grid size-8 place-items-center rounded-full"
          >
            <Check className="size-5" />
          </span>
        )}
      </button>
      <TileTooltip
        id={tooltipId}
        tile={tile}
        name={data?.name ?? tile.cardId}
        open={showTooltip}
        pinned={pinned && !single && !inert}
        onChooseEffect={onChooseEffect}
      />
    </motion.div>
  );
}

function TileTooltip({
  id,
  tile,
  name,
  open,
  pinned,
  onChooseEffect,
}: {
  id: string;
  tile: EffectRowTile;
  name: string;
  open: boolean;
  pinned: boolean;
  onChooseEffect: (effect: EffectRowEffect) => void;
}) {
  return (
    <div
      id={id}
      role="tooltip"
      className={cn(
        "border-gb-border-strong bg-gb-surface-info absolute top-full left-1/2 z-50 mt-3 w-96 -translate-x-1/2 rounded-md border px-4 py-3 text-left shadow-lg",
        open ? "block" : "hidden"
      )}
      data-testid="effect-tile-tooltip"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-gb-text-bright text-base font-bold">{name}</span>
        <span className="text-gb-text-subtle text-base">
          {pinned ? "Choose an effect" : (tile.zoneBadge ?? "")}
        </span>
      </div>
      <hr className="border-gb-border my-2" />
      <ul className="flex flex-col gap-2">
        {tile.lines.map((line, index) => {
          const effect = line.pending;
          if (effect && pinned) {
            return (
              <li key={index}>
                <button
                  type="button"
                  data-choice-id={effect.choiceId}
                  onClick={() => onChooseEffect(effect)}
                  className="hover:bg-gb-surface-raised focus-visible:ring-gb-accent-blue text-gb-text-bright w-full rounded-md px-2 py-1 text-left outline-none focus-visible:ring-4"
                >
                  <EffectText
                    text={line.text}
                    className="text-lg leading-snug"
                  />
                </button>
              </li>
            );
          }
          return (
            <li
              key={index}
              className={cn(
                "px-2 text-lg leading-snug",
                effect ? "text-gb-text-bright" : "text-gb-text-dim"
              )}
            >
              <EffectText text={line.text} className="text-lg leading-snug" />
              {line.used && " (used)"}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
