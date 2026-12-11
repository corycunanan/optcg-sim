"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Eye, Info, RotateCcw } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { CardDb } from "@shared/game-types";
import { cn } from "@/lib/utils";
import { EffectText } from "@/components/cards/effect-text";
import type { EffectModalOrigin } from "@/lib/game/effect-modal";
import {
  enterConfirms,
  isTextEntry,
  promptAnnouncement,
  promptButtonId,
  type PromptButton,
} from "@/lib/game/prompt-commit";
import { CardFront } from "../card/card-front";
import { CardTooltip } from "../use-card-tooltip";
import { GameButton } from "../game-button";
import {
  EFFECT_MODAL_BUTTON_GAP,
  EFFECT_MODAL_SIDE_GAP,
  EFFECT_MODAL_SOURCE_H,
  EFFECT_MODAL_SOURCE_W,
  EFFECT_MODAL_W,
} from "../board-layout/constants";

export interface EffectModalAction extends PromptButton {
  onSelect: () => void;
}

/** A choice answered by one click on its own button (Top, Bottom, a number).
 * Its label is the choice itself, so it is not one of the button words. */
export interface EffectModalChoice {
  id: string;
  label: string;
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
  /** Battle prompts only (§7.4): the battle line, under the headline. */
  battleLine?: React.ReactNode;
  /** Card picks only: "Select 1 from your hand". */
  helper?: string;
  /** Picks with a total limit: the running total after the helper line,
   * marked when it does not yet meet the limit (OPT-1113). */
  helperTotal?: { text: string; met: boolean };
  /** Rendered left to right, primary last (see `promptButtons`). */
  actions: EffectModalAction[];
  /** Button choices (Top or Bottom, Active or Rested): rendered in the
   * button row, before the actions. A click commits (§6.6). */
  choices?: EffectModalChoice[];
  /** Prompt content under the headline: the number row of "Choose a
   * number". Hidden with the rest of the modal on "Look at board". */
  body?: React.ReactNode;
  /** "Look at board": the modal shrinks to its headline (Prompt Spec §2). */
  hidden: boolean;
  /** Omitted only where the modal has no "Look at board" button: the
   * opening-hand mulligan (Cory, 2026-12-11). */
  onToggleHidden?: () => void;
  /** Prompts that stage a selection pass this; Reset then sits under the
   * "Look at board" button and clears the staged selection only. */
  reset?: { onReset: () => void; disabled?: boolean };
  /** Move keyboard focus into the modal when it opens (OPT-1114). Views
   * that ask nothing of this player (the waiting view) pass false: they are
   * announced without taking focus. */
  takeFocus?: boolean;
  /** The waiting player's read-only view of the opponent's prompt (§10):
   * red top border, animated dots after the headline, no buttons. */
  waiting?: boolean;
}

/** Long enough for a live region added with the modal to be registered
 * before its text arrives, so screen readers announce it. */
const ANNOUNCE_DELAY_MS = 150;

/**
 * The top-center effect modal every prompt answers through
 * (docs/design/PROMPT-SPEC.md §2). Compact at rest: source art, the eyebrow
 * (name · ID · origin), the headline and the helper line. The effect text
 * opens on hover or keyboard focus and makes the modal taller, never wider.
 * The buttons fill the compact height and keep it when the text opens.
 *
 * "Look at board" (and Reset, on prompts that stage a selection) sit outside
 * the panel, 12 px from its right edge. Positioning belongs to the caller:
 * this renders the frame at its fixed width, in the board's zoomed
 * coordinates; hidden, the frame shrinks to the headline.
 */
export function EffectModal({
  cardDb,
  source,
  origin,
  headline,
  effectText,
  battleLine,
  helper,
  helperTotal,
  actions,
  choices = [],
  body,
  hidden,
  onToggleHidden,
  reset,
  takeFocus = true,
  waiting = false,
}: EffectModalProps) {
  const headlineId = useId();
  const originId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const effectId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // Set around the open effect's own focus() call: that focus announces the
  // modal but must not open the effect text (OPT-1118).
  const openingFocusRef = useRef(false);
  const infoId = useId();
  const expanded = !hidden && !!effectText && (hovered || focused);
  const textRef = useRef<HTMLDivElement>(null);
  const [compactHeight, setCompactHeight] = useState<number>(
    source ? EFFECT_MODAL_SOURCE_H : 0
  );

  // Buttons take the compact modal's height: the source art or the text
  // column, whichever is taller. Measured only while the effect text is
  // closed so opening it never stretches the buttons. offsetHeight is in the
  // element's own (pre-zoom, pre-transform) px, the same units as `height`.
  const measure = useCallback(() => {
    if (expanded || hidden) return;
    const text = textRef.current;
    if (!text) return;
    const next = Math.max(
      source ? EFFECT_MODAL_SOURCE_H : 0,
      text.offsetHeight
    );
    setCompactHeight((current) => (current === next ? current : next));
  }, [expanded, hidden, source]);

  useLayoutEffect(() => {
    measure();
    const text = textRef.current;
    if (!text || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => observer.disconnect();
  }, [measure, headline, helper, helperTotal?.text, origin.label, battleLine]);

  // Enter is the shortcut for Confirm while Confirm is enabled (§4).
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  });
  useEffect(() => {
    if (hidden) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const current = actionsRef.current;
      if (!enterConfirms(event, current)) return;
      // Capture phase, before the focused pick card's own Enter handler
      // would toggle it (OPT-1111).
      event.preventDefault();
      event.stopPropagation();
      current.find((action) => action.word === "Confirm")?.onSelect();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [hidden]);

  // Once per prompt (callers key the modal by prompt): take focus so the
  // buttons are one Tab away, or, when focus must stay where it is (the
  // player is typing, the modal is hidden, or it asks nothing of them),
  // announce origin and headline through the live region instead. Focusing
  // the dialog already reads its label, so the two never both fire.
  const openingRef = useRef({ hidden, takeFocus, origin, headline });
  useEffect(() => {
    const opening = openingRef.current;
    const active =
      typeof document === "undefined" ? null : document.activeElement;
    if (opening.takeFocus && !opening.hidden && !isTextEntry(active)) {
      openingFocusRef.current = true;
      try {
        panelRef.current?.focus({ preventScroll: true });
      } finally {
        openingFocusRef.current = false;
      }
      return;
    }
    const text = promptAnnouncement(opening.origin, opening.headline);
    const timer = setTimeout(() => setAnnouncement(text), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  const sourceData = source ? (cardDb[source.cardId] ?? null) : null;
  const sourceName = source ? (sourceData?.name ?? source.cardId) : null;

  return (
    <div
      className="relative"
      style={{ width: hidden ? "max-content" : EFFECT_MODAL_W }}
      data-testid="effect-modal-frame"
    >
      <div
        aria-live="polite"
        className="sr-only"
        data-testid="effect-modal-announcement"
      >
        {announcement}
      </div>
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`${originId} ${headlineId}`}
        aria-describedby={effectText ? effectId : undefined}
        data-testid="effect-modal"
        data-expanded={expanded ? "true" : "false"}
        data-hidden={hidden ? "true" : "false"}
        data-waiting={waiting ? "true" : "false"}
        className={cn(
          "border-gb-border-strong bg-gb-surface focus-visible:ring-gb-accent-blue pointer-events-auto flex w-full items-start rounded-md border border-t-4 shadow-lg outline-none focus-visible:ring-4",
          waiting ? "border-t-gb-accent-red" : "border-t-gb-accent-amber",
          hidden ? "px-4 py-3" : "p-3"
        )}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={(event) => {
          // The modal opens compact (§4): its own focus on open, and focus a
          // mouse click leaves on a button, do not open the text. Keyboard
          // focus does, and so does the info button however it is reached.
          if (openingFocusRef.current) return;
          const target = event.target as HTMLElement;
          if (target.id === infoId || isKeyboardFocus(target)) {
            setFocused(true);
          }
        }}
        onBlur={(event) => {
          if (
            !event.currentTarget.contains(event.relatedTarget as Node | null)
          ) {
            setFocused(false);
          }
        }}
      >
        <div className="flex min-w-0 flex-1 items-start gap-4">
          {source && !hidden && (
            <div
              className="relative shrink-0"
              style={{
                width: EFFECT_MODAL_SOURCE_W,
                height: EFFECT_MODAL_SOURCE_H,
              }}
              data-testid="effect-modal-source"
            >
              <CardFront data={sourceData} fallbackLabel={source.cardId} />
            </div>
          )}

          <div ref={textRef} className="flex min-w-0 flex-1 flex-col">
            <p
              className={cn(
                "text-gb-text-subtle text-base leading-tight",
                hidden && "hidden"
              )}
            >
              {source && sourceName && (
                <>
                  <CardTooltip data={sourceData} cardId={source.cardId}>
                    <button
                      type="button"
                      className="text-gb-text focus-visible:ring-gb-accent-blue cursor-help rounded-md underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-4"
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
                id={originId}
                className={cn(
                  origin.opponent
                    ? "text-gb-accent-red font-semibold"
                    : undefined
                )}
              >
                {origin.label}
              </span>
              {origin.cost && (
                <span className="text-gb-accent-amber font-semibold">
                  {" · Cost"}
                </span>
              )}
              {effectText && (
                <span
                  id={infoId}
                  tabIndex={0}
                  role="button"
                  aria-label="Show the full effect text"
                  aria-expanded={expanded}
                  aria-controls={effectId}
                  className="text-gb-text-dim focus-visible:ring-gb-accent-blue ml-1 inline-flex rounded-md align-middle outline-none focus-visible:ring-4"
                >
                  <Info aria-hidden="true" className="size-4" />
                </span>
              )}
            </p>

            <h2
              id={headlineId}
              className={cn(
                "text-gb-text-bright text-xl leading-tight font-bold",
                !hidden && "mt-2"
              )}
            >
              {headline}
              {waiting && <WaitingDots />}
            </h2>

            {effectText && (
              <div
                id={effectId}
                data-testid="effect-modal-effect-text"
                className={cn("mt-2", expanded ? "block" : "hidden")}
              >
                <EffectText
                  text={effectText}
                  className="text-gb-text text-lg leading-snug"
                />
              </div>
            )}

            {battleLine && !hidden && (
              <div className="mt-2" data-testid="effect-modal-battle-line">
                {battleLine}
              </div>
            )}

            {body && !hidden && (
              <div className="mt-2" data-testid="effect-modal-body">
                {body}
              </div>
            )}

            {helper && !hidden && (
              <p className="text-gb-accent-blue mt-2 text-base leading-tight font-semibold">
                {helper}
                {helperTotal && (
                  <>
                    <span aria-hidden="true">{" · "}</span>
                    <span
                      data-testid="effect-modal-total"
                      data-met={helperTotal.met ? "true" : "false"}
                      className={cn(
                        !helperTotal.met && "text-gb-accent-amber"
                      )}
                    >
                      {helperTotal.text}
                      {!helperTotal.met && (
                        <span className="sr-only"> (not yet met)</span>
                      )}
                    </span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        {actions.length + choices.length > 0 && !hidden && !waiting && (
          <div
            className="flex shrink-0 items-start gap-2"
            style={{ marginLeft: EFFECT_MODAL_BUTTON_GAP }}
            data-testid="effect-modal-actions"
          >
            {choices.map((choice) => (
              <GameButton
                key={choice.id}
                data-action={`choice-${choice.id}`}
                variant="secondary"
                disabled={choice.disabled}
                onClick={choice.onSelect}
                className="w-28 text-base font-bold focus-visible:ring-4"
                style={{ height: compactHeight }}
              >
                {choice.label}
              </GameButton>
            ))}
            {actions.map((action) => (
              <GameButton
                key={action.word}
                data-action={promptButtonId(action.word)}
                variant={action.primary ? "green" : "secondary"}
                disabled={action.disabled}
                onClick={action.onSelect}
                className="w-28 text-base font-bold focus-visible:ring-4"
                style={{ height: compactHeight }}
              >
                {action.word}
              </GameButton>
            ))}
          </div>
        )}
      </div>

      <div
        className="pointer-events-auto absolute top-0 left-full flex flex-col gap-2"
        style={{ marginLeft: EFFECT_MODAL_SIDE_GAP }}
        data-testid="effect-modal-side"
      >
        {onToggleHidden && (
          <GameButton
            data-action="look-at-board"
            aria-pressed={hidden}
            onClick={onToggleHidden}
            className="bg-gb-surface h-10 min-w-42 text-base font-bold shadow-lg focus-visible:ring-4"
          >
            <Eye aria-hidden="true" className="size-4" />
            {hidden ? "Show prompt" : "Look at board"}
          </GameButton>
        )}
        {reset && !hidden && (
          <GameButton
            data-action="reset"
            disabled={reset.disabled}
            onClick={reset.onReset}
            className="bg-gb-surface h-10 min-w-42 text-base font-bold shadow-lg focus-visible:ring-4"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            Reset
          </GameButton>
        )}
      </div>
    </div>
  );
}

/** True when the element shows a keyboard focus ring (`:focus-visible`),
 * that is, focus arrived by Tab rather than by a click. Engines that cannot
 * parse the selector count every focus as keyboard focus. */
function isKeyboardFocus(element: HTMLElement): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}

/** "Opponent is choosing..." — three dots that fade in turn. Static under
 * reduced motion. Hidden from assistive tech: the headline says it all. */
function WaitingDots() {
  const reducedMotion = useReducedMotion();
  return (
    <span aria-hidden="true" data-testid="effect-modal-waiting-dots">
      {[0, 1, 2].map((index) =>
        reducedMotion ? (
          <span key={index}>.</span>
        ) : (
          <motion.span
            key={index}
            initial={{ opacity: 0.2 }}
            animate={{ opacity: [0.2, 1, 0.2] }}
            transition={{
              duration: 1.2,
              repeat: Infinity,
              delay: index * 0.2,
              ease: "easeInOut",
            }}
          >
            .
          </motion.span>
        )
      )}
    </span>
  );
}
