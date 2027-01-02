"use client";

import React, { useEffect, useId, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { CardDb, CardInstance } from "@shared/game-types";
import { Card } from "../card";
import { GameButton } from "../game-button";
import { HAND_CARD_W } from "./constants";
import { motionTime } from "@/lib/animation-speed";

/** Board px in the 1920 frame (Prompt Spec §2; consolidated mock). */
export const INTERRUPTION_DIALOG_W = 440;

export interface InterruptionDialogProps {
  eyebrow: string;
  question: string;
  onConfirm: () => void;
  onBack: () => void;
  /** Button words; default Confirm and Back. */
  confirmLabel?: string;
  backLabel?: string;
}

const FOCUSABLE = "button:not([disabled])";

/**
 * The interruption dialog (docs/design/PROMPT-SPEC.md §2): a small dialog in
 * the center of the board that confirms a drop the player just made, with one
 * question and Confirm + Back. It renders in the board's zoomed coordinates;
 * the caller positions it. Focus moves to Confirm on open and stays inside
 * the dialog; Escape is Back.
 */
export function InterruptionDialog({
  eyebrow,
  question,
  onConfirm,
  onBack,
  confirmLabel = "Confirm",
  backLabel = "Back",
}: InterruptionDialogProps) {
  const questionId = useId();
  const eyebrowId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const backRef = useRef(onBack);
  useEffect(() => {
    backRef.current = onBack;
  });

  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    ref.current
      ?.querySelector<HTMLButtonElement>('[data-action="confirm"]')
      ?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  // Escape is Back, wherever focus sits while the dialog is open.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      backRef.current();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);

  const trapTab = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const items = Array.from(
      ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !items.includes(active as HTMLElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !items.includes(active as HTMLElement))) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <motion.div
      ref={ref}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={questionId}
      aria-describedby={eyebrowId}
      data-testid="interruption-dialog"
      onKeyDown={trapTab}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: motionTime(0.16), ease: "easeOut" }}
      className="border-gb-border-strong border-t-gb-accent-amber bg-gb-surface pointer-events-auto grid gap-3 rounded-md border border-t-4 p-4 shadow-lg"
      style={{ width: INTERRUPTION_DIALOG_W }}
    >
      <p id={eyebrowId} className="text-gb-text-subtle text-base leading-tight">
        {eyebrow}
      </p>
      <h2
        id={questionId}
        className="text-gb-text-bright text-xl leading-snug font-bold"
      >
        {question}
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <GameButton
          data-action="back"
          variant="secondary"
          onClick={onBack}
          className="h-12 text-base font-bold focus-visible:ring-4"
        >
          {backLabel}
        </GameButton>
        <GameButton
          data-action="confirm"
          variant="green"
          onClick={onConfirm}
          className="h-12 text-base font-bold focus-visible:ring-4"
        >
          {confirmLabel}
        </GameButton>
      </div>
    </motion.div>
  );
}

/** How far above its target the held card floats, in board px. */
const HELD_CARD_LIFT = 40;
const HELD_CARD_NUDGE = 6;

export interface HeldCardPlace {
  left: number;
  top: number;
}

/**
 * Where the held card sits, in the board root's own px: over its target,
 * nudged right and lifted. Reads on-screen rects, so call it from an event
 * handler. An outer transform scales the root by `outerScale`.
 */
export function placeHeldCard(
  target: DOMRect | null,
  root: DOMRect | null,
  outerScale: number,
  boardScale: number
): HeldCardPlace | null {
  if (!target || !root || outerScale <= 0) return null;
  const centerX = (target.left + target.width / 2 - root.left) / outerScale;
  const top = (target.top - root.top) / outerScale;
  return {
    left: centerX + (HELD_CARD_NUDGE - HAND_CARD_W / 2) * boardScale,
    top: top - HELD_CARD_LIFT * boardScale,
  };
}

/**
 * The dropped card, hovering over its target until the interruption dialog
 * is answered (§2). Renders in the board root, between the scrim and the
 * dialog.
 */
export function HeldDropCard({
  card,
  cardDb,
  place,
  boardScale,
}: {
  card: CardInstance;
  cardDb: CardDb;
  place: HeldCardPlace;
  boardScale: number;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <div
      aria-hidden="true"
      data-testid="held-drop-card"
      className="pointer-events-none absolute z-40"
      style={place}
    >
      <motion.div
        initial={reducedMotion ? false : { rotate: 0 }}
        animate={{ rotate: reducedMotion ? 0 : -3 }}
        transition={{ duration: motionTime(0.16), ease: "easeOut" }}
      >
        <div
          style={{
            transform: `scale(${boardScale * 1.05})`,
            transformOrigin: "top left",
          }}
        >
          <Card
            variant="hand"
            data={{ cardDb, card }}
            interaction={{ tooltipDisabled: true }}
          />
        </div>
      </motion.div>
    </div>
  );
}
