"use client";

import { useCallback, useState, type ReactNode } from "react";
import { CardTile } from "@/components/cards/card-tile";
import { DEFAULT_DON_IMG } from "@/components/game/board-layout/constants";
import {
  CardBack,
  DEFAULT_LEADER_BACK_IMG,
} from "@/components/game/card/card-back";
import { CardFaces } from "@/components/game/card/card-faces";
import { CardTooltipFrame } from "@/components/game/use-card-tooltip";
import { NumberBadge, TooltipProvider } from "@/components/ui";
import { usePressAndHold } from "@/hooks/use-press-and-hold";
import type { DeckPageCard, DeckPageData } from "@/lib/decks/deck-page";
import type { DeckLayout, DeckPreview } from "@/lib/decks/deck-preview";
import { cn } from "@/lib/utils";

const DON_DECK_SIZE = 10;

interface CardBackArt {
  imageUrl: string | null;
  don?: boolean;
}

/**
 * Every card of a deck, read only (docs/design/CARDS-AND-DECKS-SPEC.md §9.2,
 * §9.3): the Leader, the main deck, then the DON!! deck.
 */
export function DeckPageCards({
  deck,
  preview,
  faceDown,
}: {
  deck: Pick<
    DeckPageData,
    "leader" | "cards" | "sleeveUrl" | "donArtUrl" | "donBackUrl"
  >;
  preview: DeckPreview;
  faceDown: boolean;
}) {
  const back = { imageUrl: deck.sleeveUrl };
  const leaderBack = {
    imageUrl: deck.sleeveUrl ?? DEFAULT_LEADER_BACK_IMG,
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <TooltipProvider disableHoverableContent>
        <ul
          aria-label="Cards in this deck"
          className="flex flex-wrap items-start justify-center gap-5"
        >
          {[deck.leader, ...deck.cards].map((card, index) => (
            <DeckCardGroup
              // The Leader could also sit in an illegal main deck.
              key={index === 0 ? "leader" : card.cardId}
              card={card}
              back={index === 0 ? leaderBack : back}
              layout={preview.layout}
              faceDown={faceDown}
            />
          ))}
        </ul>
      </TooltipProvider>
      {deck.cards.length === 0 && (
        <p className="text-content-secondary text-center text-base">
          No cards yet.
        </p>
      )}
      {preview.showDon && (
        <DonDeck
          artUrl={deck.donArtUrl ?? DEFAULT_DON_IMG}
          back={{ imageUrl: deck.donBackUrl, don: true }}
          layout={preview.layout}
          faceDown={faceDown}
        />
      )}
    </div>
  );
}

/** One card and its copies. Only the first copy is a tab stop, or a full deck
 *  would take fifty presses to get through. */
function DeckCardGroup({
  card,
  back,
  layout,
  faceDown,
}: {
  card: DeckPageCard;
  back: CardBackArt;
  layout: DeckLayout;
  faceDown: boolean;
}) {
  const first = (
    <CardTile
      name={card.name}
      cardId={card.cardId}
      imageUrl={card.imageUrl}
      tooltip={card.tooltip}
      back={back}
      faceDown={faceDown}
      copies={layout === "grid" ? card.quantity : 0}
      copiesStyle="times"
    />
  );
  const extraCopies = layout === "grid" ? 0 : card.quantity - 1;
  const copies = Array.from({ length: extraCopies }, (_, index) => (
    <CardCopy
      key={index}
      card={card}
      back={back}
      faceDown={faceDown}
      dimmed={layout === "stacked"}
    />
  ));

  if (layout === "every") {
    return (
      <>
        <li className="w-27">{first}</li>
        {copies.map((copy, index) => (
          <li key={index} aria-hidden className="w-27">
            {copy}
          </li>
        ))}
      </>
    );
  }

  return (
    <li className="max-w-full">
      <Fan first={first} rest={copies} step="w-4.5" />
      {extraCopies > 0 && !faceDown && (
        <span className="sr-only">{card.quantity} copies</span>
      )}
    </li>
  );
}

/**
 * Cards standing behind the first, each a step further right. The first comes
 * last in the DOM, so every card paints over the ones behind it. Where the fan
 * doesn't fit, the steps shrink instead of running off the page.
 */
function Fan({
  first,
  rest,
  step,
}: {
  first: ReactNode;
  rest: ReactNode[];
  step: "w-4.5" | "w-10";
}) {
  return (
    <div className="flex max-w-full flex-row-reverse justify-end">
      {rest
        .map((card, index) => (
          <div
            key={index}
            aria-hidden
            className={cn("relative min-w-0 shrink", step)}
          >
            <div className="absolute top-0 right-0 w-27">{card}</div>
          </div>
        ))
        .reverse()}
      <div className="relative w-27 shrink-0">{first}</div>
    </div>
  );
}

/** A further copy: the same tooltip on hover, nothing for the keyboard. */
function CardCopy({
  card,
  back,
  faceDown,
  dimmed,
}: {
  card: DeckPageCard;
  back: CardBackArt;
  faceDown: boolean;
  dimmed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const hold = usePressAndHold(useCallback(() => setOpen(true), []));

  return (
    <CardTooltipFrame
      data={card.tooltip}
      cardId={card.cardId}
      open={open && !faceDown}
      onOpenChange={setOpen}
      triggerProps={hold}
      passThrough
    >
      {/* The tooltip's trigger. It must take a ref, so it is a plain element. */}
      <div>
        <FlippingCard
          imageUrl={card.imageUrl}
          back={back}
          faceDown={faceDown}
          dimmed={dimmed}
        />
      </div>
    </CardTooltipFrame>
  );
}

/** A card with two faces and nothing else, turning like every other card. */
function FlippingCard({
  imageUrl,
  back,
  faceDown,
  dimmed = false,
}: {
  imageUrl: string;
  back: CardBackArt;
  faceDown: boolean;
  dimmed?: boolean;
}) {
  return (
    <div
      className={cn(
        "aspect-card relative w-full [perspective:700px]",
        dimmed && "brightness-70"
      )}
    >
      <CardFaces faceDown={faceDown}>
        <div className="bg-card rounded-card absolute inset-0 overflow-hidden shadow-sm [backface-visibility:hidden]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className="size-full object-cover"
          />
        </div>
        <CardBack
          sleeveUrl={back.imageUrl}
          donBack={back.don}
          className="shadow-sm"
        />
      </CardFaces>
    </div>
  );
}

function DonDeck({
  artUrl,
  back,
  layout,
  faceDown,
}: {
  artUrl: string;
  back: CardBackArt;
  layout: DeckLayout;
  faceDown: boolean;
}) {
  const don = (index: number, dimmed = false) => (
    <FlippingCard
      key={index}
      imageUrl={artUrl}
      back={back}
      faceDown={faceDown}
      dimmed={dimmed}
    />
  );
  const behind = Array.from({ length: DON_DECK_SIZE - 1 }, (_, i) => i + 1);

  return (
    <div
      role="img"
      aria-label={`DON!! deck, ${DON_DECK_SIZE} cards`}
      className="flex flex-wrap justify-center gap-5"
    >
      {layout === "stacked" && (
        <Fan
          first={don(0)}
          rest={behind.map((index) => don(index, true))}
          step="w-10"
        />
      )}
      {layout === "grid" && (
        <div className="relative w-27">
          {don(0)}
          {!faceDown && (
            <NumberBadge
              value={DON_DECK_SIZE}
              prefix="×"
              className="absolute right-2 bottom-2"
            />
          )}
        </div>
      )}
      {layout === "every" &&
        [0, ...behind].map((index) => (
          <div key={index} className="w-27">
            {don(index)}
          </div>
        ))}
    </div>
  );
}
