"use client";

import { useId, useRef, useState, type SyntheticEvent } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  breaksBanList,
  type DeckProblem,
} from "@/lib/deck-builder/deck-problems";
import { MAIN_DECK_SIZE } from "@/lib/deck-builder/validation";

interface DeckStatusBadgeProps {
  totalCards: number;
  /** Every broken rule, from `describeDeckProblems`. None means Ready. */
  problems: readonly DeckProblem[];
  /**
   * Makes the card names in the list buttons. Called once the list has closed,
   * so the handler can move focus to the card.
   */
  onCardSelect?: (cardId: string) => void;
}

/**
 * Whether a deck can be played (docs/design/CARDS-AND-DECKS-SPEC.md §4.3):
 * "Ready", or a yellow card count that opens the list of what's wrong. A deck
 * with banned cards or a banned pair reads "Not legal" in red, and keeps its
 * count beside that until it has 50 cards.
 *
 * On a deck tile, place it beside the tile's link rather than inside it: a
 * button can't sit in a link. Its events don't reach a clickable parent.
 */
export function DeckStatusBadge({
  totalCards,
  problems,
  onCardSelect,
}: DeckStatusBadgeProps) {
  if (problems.length === 0) return <Badge variant="fact">Ready</Badge>;

  return (
    <DeckProblemsBadge
      totalCards={totalCards}
      problems={problems}
      onCardSelect={onCardSelect}
    />
  );
}

/** React events bubble through the portal too, so the list also needs this. */
const contained = {
  onClick: stopPropagation,
  onKeyDown: stopPropagation,
  onPointerDown: stopPropagation,
};

function stopPropagation(event: SyntheticEvent) {
  event.stopPropagation();
}

function DeckProblemsBadge({
  totalCards,
  problems,
  onCardSelect,
}: DeckStatusBadgeProps) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const selectedCard = useRef<string | null>(null);
  const count = `${totalCards}/${MAIN_DECK_SIZE} cards`;

  const notLegal = breaksBanList(problems);
  const showsCount = !notLegal || totalCards !== MAIN_DECK_SIZE;
  const label = [notLegal && "Not legal", showsCount && count]
    .filter(Boolean)
    .join(", ");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={`${label}. Show deck problems.`}
        {...contained}
        // The ::after grows the touch target to 40px without changing the look.
        className="focus-visible:outline-border-focus relative flex cursor-pointer gap-2 rounded after:absolute after:-inset-2 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {notLegal && (
          <Badge variant="error" className="h-6">
            Not legal
          </Badge>
        )}
        {showsCount && (
          <Badge variant="attention" className="tabular-nums">
            {count}
          </Badge>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        aria-labelledby={headingId}
        {...contained}
        onCloseAutoFocus={(event) => {
          const cardId = selectedCard.current;
          selectedCard.current = null;
          if (cardId === null) return;
          event.preventDefault();
          onCardSelect?.(cardId);
        }}
        className="border-border-strong w-80 gap-3 p-4"
      >
        <h2 id={headingId} className="text-sm font-semibold">
          {notLegal ? "Not legal" : "Not ready yet"}
        </h2>
        <ul className="flex flex-col gap-3">
          {problems.map((problem) => (
            <li key={problem.id} className="text-content-secondary text-sm">
              {problem.parts.map((part, index) =>
                part.cardId && onCardSelect ? (
                  <button
                    key={index}
                    type="button"
                    onClick={() => {
                      selectedCard.current = part.cardId ?? null;
                      setOpen(false);
                    }}
                    className="text-gold-600 cursor-pointer text-left underline-offset-4 hover:underline"
                  >
                    {part.text}
                  </button>
                ) : (
                  <span key={index}>{part.text}</span>
                )
              )}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
