"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { z } from "zod";
import { ColorBadge } from "@/components/cards/color-badge";
import { EffectText } from "@/components/cards/effect-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { apiGet } from "@/lib/api-client";
import { listCardEffects } from "@/lib/cards/card-effect-list";
import { pickArt, usePickedArt } from "@/lib/cards/picked-art";
import { cn } from "@/lib/utils";
import {
  CardSearchResultSchema,
  type CardSearchResult,
} from "@/lib/validators/cards";
import { statsOf } from "./card-stats";
import { DeckMenu } from "./deck-menu";

const CardAnswerSchema = z.object({ data: CardSearchResultSchema });

/** Load the next cards while this many are still ahead. */
const LOAD_AHEAD = 5;

/** Where the arrow keys already mean something. */
const KEEPS_ARROW_KEYS =
  "input, textarea, select, [role=menu], [role=listbox], [data-slot=popover-content]";

/**
 * The open card (docs/design/CARDS-AND-DECKS-SPEC.md §7), with arrows through
 * the results behind it.
 */
export function CardDialog({
  cardId,
  cards,
  hasMore,
  onLoadMore,
  onNavigate,
  onFindEffect,
  onClose,
}: {
  cardId: string;
  /** The results loaded so far, in order. */
  cards: readonly CardSearchResult[];
  hasMore: boolean;
  onLoadMore: () => void;
  onNavigate: (cardId: string) => void;
  onFindEffect: (effectId: string) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocus = useReturnFocus();
  const index = cards.findIndex((card) => card.id === cardId);
  const previous = index > 0 ? cards[index - 1].id : undefined;
  const next = index >= 0 ? cards[index + 1]?.id : undefined;
  const listed = index >= 0 ? cards[index] : undefined;
  const { card, failed, retry } = useCard(cardId, listed);

  const nearEnd = hasMore && index >= 0 && index >= cards.length - LOAD_AHEAD;
  useEffect(() => {
    if (nearEnd) onLoadMore();
  }, [nearEnd, onLoadMore]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { target } = event;
      if (event.defaultPrevented) return;
      if (target instanceof Element && target.closest(KEEPS_ARROW_KEYS)) return;
      if (event.key === "ArrowLeft" && previous) onNavigate(previous);
      if (event.key === "ArrowRight" && next) onNavigate(next);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [previous, next, onNavigate]);

  const arrow = (label: string, icon: ReactNode, target?: string) => (
    <Button
      type="button"
      aria-label={label}
      onClick={() => {
        if (!target) return;
        onNavigate(target);
        // At either end this arrow goes away, and the focus with it.
        const at = cards.findIndex((other) => other.id === target);
        if (at === 0 || at === cards.length - 1) panelRef.current?.focus();
      }}
      className={cn("size-12", !target && "invisible")}
    >
      {icon}
    </Button>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            panelRef.current?.focus();
          }}
          onCloseAutoFocus={returnFocus}
          // The arrows belong to the dialog but stand outside its panel, so the
          // content is the whole window. A click beside the panel still closes.
          onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
          className="data-[state=open]:animate-in data-[state=open]:fade-in-0 fixed inset-0 z-50 grid grid-cols-2 grid-rows-[auto_minmax(0,1fr)] content-start gap-2 duration-200 outline-none min-[640px]:p-4 min-[1024px]:grid-cols-[auto_minmax(0,65rem)_auto] min-[1024px]:grid-rows-1 min-[1024px]:items-center min-[1024px]:justify-between min-[1024px]:gap-4 [@media(min-width:1024px)_and_(min-height:852px)]:items-start [@media(min-width:1024px)_and_(min-height:852px)]:pt-16"
        >
          <div className="pointer-events-none flex min-[1024px]:self-center min-[1440px]:w-30 min-[1440px]:justify-end">
            <span className="pointer-events-auto">
              {arrow("Previous card", <ChevronLeft aria-hidden />, previous)}
            </span>
          </div>
          <div
            ref={panelRef}
            tabIndex={-1}
            className="border-border bg-popover text-popover-foreground relative order-last col-span-2 max-h-full overflow-y-auto rounded-lg border p-4 shadow-lg outline-none min-[640px]:p-8 min-[1024px]:order-none min-[1024px]:col-span-1 min-[1024px]:min-h-165 [@media(min-width:1024px)_and_(min-height:852px)]:mt-8"
          >
            {card ? (
              <CardDetails
                key={card.id}
                card={card}
                onFindEffect={onFindEffect}
              />
            ) : (
              <Placeholder failed={failed} onRetry={retry} />
            )}
          </div>
          <div className="pointer-events-none flex justify-end min-[1024px]:self-center min-[1440px]:w-30 min-[1440px]:justify-start">
            <span className="pointer-events-auto">
              {arrow("Next card", <ChevronRight aria-hidden />, next)}
            </span>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

/** A card from the results needs no request. One opened from a link does. */
function useCard(cardId: string, listed: CardSearchResult | undefined) {
  const [loaded, setLoaded] = useState<CardSearchResult | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const card = listed ?? (loaded?.id === cardId ? loaded : null);
  const failed = failedId === cardId;
  const missing = !card && !failed;

  useEffect(() => {
    if (!missing) return;
    let current = true;
    apiGet(`/api/cards/${encodeURIComponent(cardId)}`, CardAnswerSchema)
      .then(({ data }) => {
        if (current) setLoaded(data);
      })
      .catch(() => {
        if (current) setFailedId(cardId);
      });
    return () => {
      current = false;
    };
  }, [cardId, missing]);

  return { card, failed, retry: () => setFailedId(null) };
}

function CloseButton() {
  return (
    <DialogClose asChild>
      <Button
        variant="ghost"
        size="icon-md"
        aria-label="Close"
        // With the columns stacked, it belongs above the art.
        className="max-[1023px]:bg-popover shrink-0 max-[1023px]:absolute max-[1023px]:top-4 max-[1023px]:right-4"
      >
        <X aria-hidden />
      </Button>
    </DialogClose>
  );
}

const COLUMNS = "grid gap-8 min-[1024px]:grid-cols-[22.5rem_minmax(0,1fr)]";

function Placeholder({
  failed,
  onRetry,
}: {
  failed: boolean;
  onRetry: () => void;
}) {
  if (failed) {
    return (
      <div className="flex flex-col items-end">
        <CloseButton />
        <div
          role="alert"
          className="flex w-full flex-col items-center gap-4 pt-16 text-center"
        >
          <DialogTitle>Couldn&apos;t load this card.</DialogTitle>
          <Button type="button" size="md" elevation="flat" onClick={onRetry}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={COLUMNS} aria-busy>
      <Skeleton className="aspect-card rounded-card mx-auto w-full max-w-90" />
      <div className="flex flex-col gap-4">
        <DialogTitle className="sr-only">Loading card</DialogTitle>
        <div className="flex justify-end">
          <CloseButton />
        </div>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-12 w-1/2" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}

function CardDetails({
  card,
  onFindEffect,
}: {
  card: CardSearchResult;
  onFindEffect: (effectId: string) => void;
}) {
  const [deckMenuOpen, setDeckMenuOpen] = useState(false);
  const effects = listCardEffects(card.effectTags);
  const facts = [
    { label: "Attributes", values: card.attribute },
    { label: "Traits", values: card.traits },
  ].filter(({ values }) => values.length > 0);

  return (
    <div className={COLUMNS}>
      <CardArts card={card} />
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-3" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-content-secondary pr-2 font-mono text-sm">
                {card.id}
              </span>
              {card.color.map((color) => (
                <ColorBadge key={color} color={color} />
              ))}
              <Badge variant="fact">{card.type}</Badge>
              {card.banStatus !== "LEGAL" && (
                <Badge variant="error" className="h-6 font-semibold">
                  {card.banStatus === "BANNED" ? "Banned" : "Restricted"}
                </Badge>
              )}
            </div>
            <DialogTitle className="font-display text-3xl">
              {card.name}
            </DialogTitle>
          </div>
          <CloseButton />
        </div>
        <dl className="flex flex-wrap gap-10">
          {statsOf(card).map(({ label, value }) => (
            <div key={label} className="flex flex-col gap-1">
              <dt className="text-content-tertiary text-sm">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {value?.toLocaleString("en-US")}
              </dd>
            </div>
          ))}
        </dl>
        {facts.length > 0 && (
          <div className="flex flex-wrap gap-x-10 gap-y-4">
            {facts.map(({ label, values }) => (
              <div key={label} className="flex flex-col gap-2">
                <h3 className="text-content-tertiary text-sm">{label}</h3>
                <div className="flex flex-wrap gap-2">
                  {values.map((value) => (
                    <Badge key={value} variant="fact">
                      {value}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {(card.effectText || card.triggerText) && (
          <div className="border-border bg-surface-1 flex flex-col gap-4 rounded-md border p-4 text-base">
            {card.effectText && (
              <EffectText text={card.effectText} className="text-base" />
            )}
            {card.triggerText && (
              <EffectText text={card.triggerText} className="text-base" />
            )}
          </div>
        )}
        {effects.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">
              Find cards with the same effect
            </h3>
            <div className="flex flex-wrap gap-2">
              {effects.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onFindEffect(id)}
                  className="bg-accent-soft border-gold-500 hover:bg-surface-2 focus-visible:outline-border-focus h-8 cursor-pointer rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <DeckMenu
          card={card}
          open={deckMenuOpen}
          onOpenChange={setDeckMenuOpen}
          side="top"
          align="end"
        >
          <Button
            type="button"
            variant="gold"
            elevation="flat"
            className="mt-auto self-end"
          >
            Add to deck
            <Plus aria-hidden />
          </Button>
        </DeckMenu>
      </div>
    </div>
  );
}

/** The large art and its picker. A pick changes the card's tile too. */
function CardArts({ card }: { card: CardSearchResult }) {
  const pickedArt = usePickedArt(card.id);
  const arts = [
    { id: "original", label: "Original", imageUrl: card.imageUrl },
    ...card.artVariants,
  ];
  const picked = arts.find(({ imageUrl }) => imageUrl === pickedArt) ?? arts[0];

  return (
    <div className="mx-auto flex w-full max-w-90 flex-col gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={picked.imageUrl}
        src={picked.imageUrl}
        alt={`${card.name}, ${picked.label}`}
        className="bg-card aspect-card rounded-card w-full object-cover shadow-md"
      />
      {arts.length > 1 && (
        <div className="flex items-center gap-4">
          <div role="group" aria-label="Art" className="flex flex-wrap gap-2">
            {arts.map((art) => (
              <button
                key={art.id}
                type="button"
                aria-label={art.label}
                aria-pressed={art === picked}
                onClick={() =>
                  pickArt(card.id, art === arts[0] ? null : art.imageUrl)
                }
                className={cn(
                  "rounded-card focus-visible:outline-border-focus w-12 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4",
                  art === picked && "ring-gold-500 ring-2"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={art.imageUrl}
                  alt=""
                  className="bg-card aspect-card rounded-card w-full object-cover"
                />
              </button>
            ))}
          </div>
          <span className="text-content-secondary text-sm">{picked.label}</span>
        </div>
      )}
    </div>
  );
}
