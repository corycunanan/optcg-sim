"use client";

import { useCallback, useEffect, useRef } from "react";

/** How long a touch must rest on a trigger before its tooltip opens. */
export const PRESS_AND_HOLD_MS = 450;
/** A touch that moves further than this is a drag or a scroll, not a hold. */
const HOLD_SLOP_PX = 8;

export interface PressAndHoldHandlers {
  onPointerDown: (event: React.PointerEvent) => void;
  onPointerMove: (event: React.PointerEvent) => void;
  onPointerUp: (event: React.PointerEvent) => void;
  onPointerCancel: (event: React.PointerEvent) => void;
  onPointerLeave: (event: React.PointerEvent) => void;
  onClickCapture: (event: React.MouseEvent) => void;
  onContextMenuCapture: (event: React.MouseEvent) => void;
}

/**
 * Press-and-hold for touch (Prompt Spec §1 principle 5, OPT-1082): a touch
 * that rests on the trigger for `PRESS_AND_HOLD_MS` calls `onHold`. Once it
 * fires, the rest of that touch is swallowed: the click that follows the
 * release, the long-press context menu, and every pointer move (so no drag
 * can start from it). Mouse and pen input pass through untouched; hover and
 * focus stay the tooltip's own business.
 */
export function usePressAndHold(onHold: () => void): PressAndHoldHandlers {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number; pointerId: number } | null>(
    null
  );
  const held = useRef(false);
  const releaseMoveBlock = useRef<(() => void) | null>(null);
  const onHoldRef = useRef(onHold);
  useEffect(() => {
    onHoldRef.current = onHold;
  });

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const endHold = useCallback(() => {
    clearTimer();
    start.current = null;
    releaseMoveBlock.current?.();
    releaseMoveBlock.current = null;
  }, [clearTimer]);

  useEffect(() => endHold, [endHold]);

  const onPointerDown = useCallback(
    (event: React.PointerEvent) => {
      held.current = false;
      if (event.pointerType !== "touch") return;
      endHold();
      start.current = {
        x: event.clientX,
        y: event.clientY,
        pointerId: event.pointerId,
      };
      timer.current = setTimeout(() => {
        timer.current = null;
        held.current = true;
        const pointerId = start.current?.pointerId;
        // Hide the rest of this touch's moves from the board's drag sensor,
        // which listens on the document: a window capture listener runs
        // first and stops them there.
        const blockMove = (moveEvent: PointerEvent) => {
          if (moveEvent.pointerId === pointerId) moveEvent.stopPropagation();
        };
        const unblock = () => {
          window.removeEventListener("pointermove", blockMove, true);
          window.removeEventListener("pointerup", unblockSoon, true);
          window.removeEventListener("pointercancel", unblockSoon, true);
        };
        const unblockSoon = () => setTimeout(unblock, 0);
        window.addEventListener("pointermove", blockMove, true);
        window.addEventListener("pointerup", unblockSoon, true);
        window.addEventListener("pointercancel", unblockSoon, true);
        releaseMoveBlock.current = unblock;
        onHoldRef.current();
      }, PRESS_AND_HOLD_MS);
    },
    [endHold]
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent) => {
      const origin = start.current;
      if (!origin || held.current || event.pointerId !== origin.pointerId) {
        return;
      }
      if (
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) >
        HOLD_SLOP_PX
      ) {
        endHold();
      }
    },
    [endHold]
  );

  const onPointerUp = useCallback(() => {
    clearTimer();
    start.current = null;
  }, [clearTimer]);

  const onPointerLeave = useCallback((event: React.PointerEvent) => {
    // A touch release also fires pointerleave; after a hold it must not
    // close the tooltip the hold just opened.
    if (event.pointerType === "touch" && held.current) event.preventDefault();
  }, []);

  const swallowAfterHold = useCallback((event: React.MouseEvent) => {
    if (!held.current) return;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const onClickCapture = useCallback(
    (event: React.MouseEvent) => {
      swallowAfterHold(event);
      held.current = false;
    },
    [swallowAfterHold]
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: endHold,
    onPointerLeave,
    onClickCapture,
    onContextMenuCapture: swallowAfterHold,
  };
}
