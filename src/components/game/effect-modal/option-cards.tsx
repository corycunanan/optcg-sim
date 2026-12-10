"use client";

import React, { useId, useRef, useState } from "react";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChoiceOption } from "@/lib/game/choice-options";
import { usePressAndHold } from "@/hooks/use-press-and-hold";
import { motionTime } from "@/lib/animation-speed";

/** Option card size and gap in board px (1920 frame), from the consolidated
 * mock: 220 × 280 cards, 250 px apart. */
export const OPTION_CARD_W = 220;
export const OPTION_CARD_H = 280;
const OPTION_STAGGER_S = 0.06;

export interface OptionCardsProps {
  options: ChoiceOption[];
  /** "click": a click commits (choose between effects). "select": a click
   * selects and the modal's Confirm commits (choose a cost). */
  mode: "click" | "select";
  selectedId: string | null;
  onPick: (id: string) => void;
  /** Board-space y of the center line the row sits on. */
  top: number;
}

/**
 * "Choose one" option cards over a dimmed board (Prompt Spec §6.6). Rendered
 * inside the scaled board, so sizes are board px and the inside-board floor
 * applies. "Look at board" unmounts them; the caller owns that.
 */
export function OptionCards({
  options,
  mode,
  selectedId,
  onPick,
  top,
}: OptionCardsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const groupLabel = mode === "select" ? "Costs" : "Options";

  const moveFocus = (from: number, step: number) => {
    const count = options.length;
    for (let offset = 1; offset <= count; offset++) {
      const next = refs.current[(from + step * offset + count * offset) % count];
      if (next) {
        next.focus();
        return;
      }
    }
  };

  return (
    <>
      <motion.div
        aria-hidden="true"
        className="bg-gb-board-dark/60 pointer-events-auto absolute inset-0 z-40"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: motionTime(0.18), ease: "easeOut" }}
        data-testid="option-cards-scrim"
      />
      <div
        role={mode === "select" ? "radiogroup" : "group"}
        aria-label={groupLabel}
        className="pointer-events-none absolute inset-x-0 z-40 flex justify-center gap-8"
        style={{ top: top - OPTION_CARD_H / 2 }}
        data-testid="option-cards"
      >
        {options.map((option, index) => (
          <OptionCard
            key={option.id ?? `unavailable-${index}`}
            ref={(element) => {
              refs.current[index] = element;
            }}
            option={option}
            index={index}
            mode={mode}
            selected={option.id !== null && option.id === selectedId}
            onPick={onPick}
            onArrow={(step) => moveFocus(index, step)}
          />
        ))}
      </div>
    </>
  );
}

interface OptionCardProps {
  option: ChoiceOption;
  index: number;
  mode: "click" | "select";
  selected: boolean;
  onPick: (id: string) => void;
  onArrow: (step: number) => void;
  ref: React.Ref<HTMLButtonElement>;
}

function OptionCard({
  option,
  index,
  mode,
  selected,
  onPick,
  onArrow,
  ref,
}: OptionCardProps) {
  const reasonId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [held, setHeld] = useState(false);
  const holdHandlers = usePressAndHold(() => setHeld(true));
  const showReason = option.disabled && (hovered || focused || held);

  const pick = () => {
    if (option.disabled || option.id === null) return;
    onPick(option.id);
  };

  return (
    <motion.div
      className="pointer-events-auto relative"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: motionTime(0.2),
        ease: "easeOut",
        delay: motionTime(index * OPTION_STAGGER_S),
      }}
    >
      <button
        ref={ref}
        type="button"
        role={mode === "select" ? "radio" : undefined}
        aria-checked={mode === "select" ? selected : undefined}
        aria-disabled={option.disabled || undefined}
        aria-describedby={option.disabled ? reasonId : undefined}
        data-option-id={option.id ?? undefined}
        data-state={
          option.disabled ? "disabled" : selected ? "selected" : "available"
        }
        onClick={pick}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight" || event.key === "ArrowDown") {
            event.preventDefault();
            onArrow(1);
          } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
            event.preventDefault();
            onArrow(-1);
          }
        }}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={(event) => {
          setHovered(false);
          setHeld(false);
          holdHandlers.onPointerLeave(event);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setHeld(false);
        }}
        onPointerDown={holdHandlers.onPointerDown}
        onPointerMove={holdHandlers.onPointerMove}
        onPointerUp={holdHandlers.onPointerUp}
        onPointerCancel={holdHandlers.onPointerCancel}
        onClickCapture={holdHandlers.onClickCapture}
        onContextMenuCapture={holdHandlers.onContextMenuCapture}
        className={cn(
          "border-gb-border-strong bg-gb-surface-raised focus-visible:ring-gb-accent-blue relative grid grid-rows-[auto_auto_1fr] gap-3 rounded-lg border-2 px-5 py-6 text-center shadow-lg outline-none transition-[transform,border-color,box-shadow,opacity] duration-150 ease-out focus-visible:ring-4",
          option.disabled
            ? "cursor-not-allowed opacity-40 grayscale"
            : "hover:border-gb-signal-eligible cursor-pointer hover:-translate-y-2",
          selected && "border-gb-signal-selected ring-gb-signal-selected ring-4"
        )}
        style={{ width: OPTION_CARD_W, height: OPTION_CARD_H }}
      >
        <span
          aria-hidden="true"
          className="bg-gb-accent-amber text-gb-board-dark font-display mx-auto grid size-16 place-items-center rounded-full text-2xl font-bold"
        >
          {option.emblem}
        </span>
        <span className="text-gb-text-bright text-xl leading-tight font-bold">
          {option.title}
        </span>
        <span className="text-gb-text text-lg leading-snug">
          {option.text ?? ""}
        </span>
        {selected && (
          <span
            aria-hidden="true"
            className="bg-gb-signal-selected text-gb-board-dark absolute top-2 right-2 grid size-8 place-items-center rounded-full"
          >
            <Check className="size-5" />
          </span>
        )}
      </button>
      {option.disabled && (
        <div
          id={reasonId}
          role="tooltip"
          className={cn(
            "border-gb-border-strong bg-gb-surface-info absolute top-full left-1/2 z-50 mt-2 w-72 -translate-x-1/2 rounded-md border px-4 py-3 text-left shadow-lg",
            showReason ? "block" : "hidden"
          )}
        >
          <p className="text-gb-text-bright text-base font-semibold">
            {"Can't choose this"}
          </p>
          <p className="text-gb-text text-base">{option.reason}</p>
        </div>
      )}
    </motion.div>
  );
}
