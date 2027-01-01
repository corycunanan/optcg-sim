"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePressAndHold } from "@/hooks/use-press-and-hold";
import type { CardData, CardInstance } from "@shared/game-types";
import { TooltipRoot, TooltipTrigger, TooltipContent } from "@/components/ui";
import { CardTooltipContent } from "./card/card-tooltip-content";

/**
 * Wrapper component that renders a shadcn Tooltip around a card element.
 * Used by modal card components (ArrangeTopCards, SelectTarget, etc.)
 * where the trigger element needs a ref and event handlers.
 */
/**
 * Hover dwell before a card tooltip opens. Long enough that sweeping the
 * pointer across a hand doesn't flash every card's tooltip, short enough to
 * still feel immediate. Once one is open, Radix's skip-delay lets the next
 * card's tooltip open at once.
 */
export const CARD_TOOLTIP_DELAY_MS = 150;

/** Elements that take keyboard focus on a card's behalf. */
const FOCUS_HOST = "button, a[href], [tabindex]:not([tabindex='-1'])";

export function CardTooltip({
  data,
  cardId,
  card,
  attachedDonCount,
  notice,
  children,
}: {
  data: CardData | null;
  cardId: string | undefined;
  card?: CardInstance | null;
  attachedDonCount?: number;
  notice?: string;
  children: React.ReactNode;
}) {
  if (!data) return <>{children}</>;

  return (
    <CardTooltipRoot
      data={data}
      cardId={cardId}
      card={card}
      attachedDonCount={attachedDonCount}
      notice={notice}
    >
      {children}
    </CardTooltipRoot>
  );
}

/**
 * Opens on hover and on keyboard focus (Radix), and on press-and-hold for
 * touch (OPT-1082). Escape and moving focus away close it (Radix). A hold
 * never also fires the click or starts a drag.
 */
function CardTooltipRoot({
  data,
  cardId,
  card,
  attachedDonCount,
  notice,
  children,
}: {
  data: CardData;
  cardId: string | undefined;
  card?: CardInstance | null;
  attachedDonCount?: number;
  notice?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const openFromHold = useCallback(() => setOpen(true), []);
  const hold = usePressAndHold(openFromHold);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [focusHost, setFocusHost] = useState<HTMLElement | null>(null);

  // Most cards are not focusable themselves: keyboard focus lands on the
  // field slot or hand slot around them. Follow that host's keyboard focus
  // so the tooltip opens for keyboard users too.
  useEffect(() => {
    // Resolve the host when focus arrives, not once at mount: a slot can
    // become focusable later (a pick starts, a card becomes playable).
    const hostOf = (trigger: HTMLElement) =>
      trigger.matches(FOCUS_HOST)
        ? null
        : (trigger.parentElement?.closest<HTMLElement>(FOCUS_HOST) ?? null);
    const onFocusIn = (event: FocusEvent) => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const host = hostOf(trigger);
      if (!host || event.target !== host) return;
      if (!host.matches(":focus-visible")) return;
      setFocusHost(host);
      setOpen(true);
    };
    const onFocusOut = (event: FocusEvent) => {
      const trigger = triggerRef.current;
      const left = event.target;
      if (!trigger || !(left instanceof Element)) return;
      if (left === trigger || !left.contains(trigger)) return;
      setFocusHost(null);
      setOpen(false);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Radix describes only its own trigger. When the tooltip was opened by
  // focus on the slot around the card, describe that slot as well, so a
  // screen reader on the focused element hears the tooltip text.
  useEffect(() => {
    const trigger = triggerRef.current;
    if (!open || !focusHost || !trigger) return;
    const contentId = trigger.getAttribute("aria-describedby");
    if (!contentId) return;
    const describedBy = () =>
      (focusHost.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter(Boolean);
    const ids = describedBy();
    if (ids.includes(contentId)) return;
    focusHost.setAttribute("aria-describedby", [...ids, contentId].join(" "));
    // Remove only this tooltip's ID: the slot may have changed its own
    // description while the tooltip was open.
    return () => {
      const rest = describedBy().filter((id) => id !== contentId);
      if (rest.length === 0) focusHost.removeAttribute("aria-describedby");
      else focusHost.setAttribute("aria-describedby", rest.join(" "));
    };
  }, [open, focusHost]);

  return (
    <CardTooltipFrame
      data={data}
      cardId={cardId}
      card={card}
      attachedDonCount={attachedDonCount}
      notice={notice}
      open={open}
      onOpenChange={setOpen}
      triggerProps={{ ref: triggerRef, ...hold }}
    >
      {children}
    </CardTooltipFrame>
  );
}

/** The tooltip's element tree, without state: placement and surface live
 * here so they can be checked without rendering. */
export function CardTooltipFrame({
  data,
  cardId,
  card,
  attachedDonCount,
  notice,
  open,
  onOpenChange,
  triggerProps,
  side = "right",
  passThrough = false,
  children,
}: {
  data: CardData;
  cardId: string | undefined;
  card?: CardInstance | null;
  attachedDonCount?: number;
  notice?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  triggerProps?: React.ComponentProps<typeof TooltipTrigger>;
  side?: "left" | "right" | "top";
  /** The tooltip ignores the pointer, so it never blocks the cards it covers. */
  passThrough?: boolean;
  children: React.ReactNode;
}) {
  return (
    <TooltipRoot
      delayDuration={CARD_TOOLTIP_DELAY_MS}
      disableHoverableContent={passThrough || undefined}
      open={open}
      onOpenChange={onOpenChange}
    >
      <TooltipTrigger asChild {...triggerProps}>
        {children}
      </TooltipTrigger>
      {/*
        The content box is only a transparent frame: CardTooltipContent paints
        the Tier-5 information surface itself (docs/design/MATERIAL-LANGUAGE.md)
        so the type/ID/color badges above it and the DON!! badge below it can
        sit outside the surface. The primitive's padding, border, fill and edge
        are reset here through tailwind-merge rather than by editing it.
        z-[250] lifts it over the full-screen pregame overlays (z-[200], e.g.
        the mulligan dialog), which would otherwise cover the primitive's z-50.
      */}
      <TooltipContent
        side={side}
        sideOffset={8}
        data-pass-through={passThrough || undefined}
        className="z-[250] w-[352px] max-w-none rounded-none border-0 bg-transparent p-0 shadow-none"
      >
        <CardTooltipContent
          data={data}
          cardId={cardId}
          card={card}
          attachedDonCount={attachedDonCount}
          notice={notice}
        />
      </TooltipContent>
    </TooltipRoot>
  );
}
