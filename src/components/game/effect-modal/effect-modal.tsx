"use client";

import React, { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import type { CardDb } from "@shared/game-types";
import { cn } from "@/lib/utils";
import { EffectText } from "@/components/cards/effect-text";
import type { EffectModalOrigin } from "@/lib/game/effect-modal";
import { CardFront } from "../card/card-front";
import { CardTooltip } from "../use-card-tooltip";
import { GameButton } from "../game-button";
import {
  EFFECT_MODAL_BUTTON_GAP,
  EFFECT_MODAL_SOURCE_H,
  EFFECT_MODAL_SOURCE_W,
} from "../board-layout/constants";

export interface EffectModalAction {
  /** Stable key and test hook ("activate", "skip", "confirm"). */
  id: string;
  label: string;
  /** The primary action is filled; everything else is outlined. */
  primary?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface EffectModalProps {
  cardDb: CardDb;
  /** Card whose effect is asking. Omitted on prompts with no source card. */
  source?: { cardId: string } | null;
  origin: EffectModalOrigin;
  headline: string;
  /** Full effect text: hidden at rest, opened on hover or focus. */
  effectText?: string;
  /** Card picks only: "Select 1 from your hand". */
  helper?: string;
  /** Rendered left to right; the caller puts the primary action last. */
  actions: EffectModalAction[];
}

/**
 * The top-center effect modal every prompt answers through
 * (docs/design/PROMPT-SPEC.md §2). Compact at rest: source art, the eyebrow
 * (name · ID · origin), the headline and the helper line. The effect text
 * opens on hover or keyboard focus and makes the modal taller, never wider.
 * The buttons fill the compact height and keep it when the text opens.
 *
 * Positioning belongs to the caller: this renders the panel only, at its
 * fixed width, inside the board's zoomed coordinates.
 */
export function EffectModal({
  cardDb,
  source,
  origin,
  headline,
  effectText,
  helper,
  actions,
}: EffectModalProps) {
  const headlineId = useId();
  const effectId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const expanded = !!effectText && (hovered || focused);
  const textRef = useRef<HTMLDivElement>(null);
  const [compactHeight, setCompactHeight] = useState<number>(
    source ? EFFECT_MODAL_SOURCE_H : 0,
  );

  // Buttons take the compact modal's height: the source art or the text
  // column, whichever is taller. Measured only while the effect text is
  // closed so opening it never stretches the buttons. offsetHeight is in the
  // element's own (pre-zoom, pre-transform) px, the same units as `height`.
  const measure = useCallback(() => {
    if (expanded) return;
    const text = textRef.current;
    if (!text) return;
    const next = Math.max(source ? EFFECT_MODAL_SOURCE_H : 0, text.offsetHeight);
    setCompactHeight((current) => (current === next ? current : next));
  }, [expanded, source]);

  useLayoutEffect(() => {
    measure();
    const text = textRef.current;
    if (!text || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => observer.disconnect();
  }, [measure, headline, helper, origin.label]);

  const sourceData = source ? (cardDb[source.cardId] ?? null) : null;
  const sourceName = source ? (sourceData?.name ?? source.cardId) : null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby={headlineId}
      aria-describedby={effectText ? effectId : undefined}
      data-testid="effect-modal"
      data-expanded={expanded ? "true" : "false"}
      className={cn(
        "pointer-events-auto flex w-full items-start rounded-md border border-gb-border-strong border-t-4 border-t-gb-accent-amber bg-gb-surface p-3 shadow-lg",
      )}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      <div className="flex min-w-0 flex-1 items-start gap-4">
        {source && (
          <div
            className="relative shrink-0"
            style={{ width: EFFECT_MODAL_SOURCE_W, height: EFFECT_MODAL_SOURCE_H }}
            data-testid="effect-modal-source"
          >
            <CardFront data={sourceData} fallbackLabel={source.cardId} />
          </div>
        )}

        <div ref={textRef} className="flex min-w-0 flex-1 flex-col">
          <p className="text-base leading-tight text-gb-text-subtle">
            {source && sourceName && (
              <>
                <CardTooltip data={sourceData} cardId={source.cardId}>
                  <button
                    type="button"
                    className="cursor-help rounded-md text-gb-text underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-4 focus-visible:ring-gb-accent-blue"
                  >
                    {sourceName}
                  </button>
                </CardTooltip>
                <span aria-hidden="true">{" · "}</span>
                <span>{source.cardId}</span>
                <span aria-hidden="true">{" · "}</span>
              </>
            )}
            <span
              className={cn(
                origin.opponent ? "font-semibold text-gb-accent-red" : undefined,
              )}
            >
              {origin.label}
            </span>
            {origin.cost && (
              <span className="font-semibold text-gb-accent-amber">{" · Cost"}</span>
            )}
            {effectText && (
              <span
                tabIndex={0}
                role="button"
                aria-label="Show the full effect text"
                aria-expanded={expanded}
                aria-controls={effectId}
                className="ml-1 inline-flex rounded-md align-middle text-gb-text-dim outline-none focus-visible:ring-4 focus-visible:ring-gb-accent-blue"
              >
                <Info aria-hidden="true" className="size-4" />
              </span>
            )}
          </p>

          <h2
            id={headlineId}
            className="mt-2 text-xl leading-tight font-bold text-gb-text-bright"
          >
            {headline}
          </h2>

          {effectText && (
            <div
              id={effectId}
              data-testid="effect-modal-effect-text"
              className={cn("mt-2", expanded ? "block" : "hidden")}
            >
              <EffectText
                text={effectText}
                className="text-lg leading-snug text-gb-text"
              />
            </div>
          )}

          {helper && (
            <p className="mt-2 text-base leading-tight font-semibold text-gb-accent-blue">
              {helper}
            </p>
          )}
        </div>
      </div>

      {actions.length > 0 && (
        <div
          className="flex shrink-0 items-start gap-2"
          style={{ marginLeft: EFFECT_MODAL_BUTTON_GAP }}
          data-testid="effect-modal-actions"
        >
          {actions.map((action) => (
            <GameButton
              key={action.id}
              data-action={action.id}
              variant={action.primary ? "green" : "secondary"}
              disabled={action.disabled}
              onClick={action.onSelect}
              className="w-28 text-base font-bold focus-visible:ring-4"
              style={{ height: compactHeight }}
            >
              {action.label}
            </GameButton>
          ))}
        </div>
      )}
    </div>
  );
}
