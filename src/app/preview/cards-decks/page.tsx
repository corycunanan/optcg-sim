"use client";

import { useState, type ReactNode } from "react";
import { ColorBadge } from "@/components/cards/color-badge";
import { DeckStatusBadge } from "@/components/decks/deck-status-badge";
import { Button, NumberBadge } from "@/components/ui";
import type { DeckProblem } from "@/lib/deck-builder/deck-problems";

/**
 * Internal preview of the pieces the Cards page, Your Decks, the deck page and
 * the builder share (docs/design/CARDS-AND-DECKS-SPEC.md §4 and §6). Not linked
 * from the app; it exists to look at them with fixed data.
 */

const COLORS = ["Red", "Green", "Blue", "Purple", "Black", "Yellow"];

function deckProblems(cards: number, hasBannedCard: boolean): DeckProblem[] {
  return [
    ...(cards < 50
      ? [
          {
            id: "deck-size",
            parts: [{ text: `Add ${50 - cards} more cards.` }],
          },
        ]
      : []),
    ...(hasBannedCard
      ? [
          {
            id: "ban-status",
            parts: [
              { text: "Banned: " },
              { text: "Nami", cardId: "OP01-016" },
              { text: "." },
            ],
          },
        ]
      : []),
  ];
}

export default function CardsAndDecksPreviewPage() {
  return (
    <div className="h-full overflow-y-auto p-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-12">
        <h1 className="font-display text-3xl">Cards and decks pieces</h1>
        <BadgesSection />
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-display text-2xl">{title}</h2>
      {children}
    </section>
  );
}

function BadgesSection() {
  const [cards, setCards] = useState(38);
  const [hasBannedCard, setHasBannedCard] = useState(true);
  const [opened, setOpened] = useState(0);

  return (
    <Section title="Badges">
      <div className="flex flex-wrap items-center gap-2">
        {COLORS.map((color) => (
          <ColorBadge key={color} color={color} />
        ))}
        <NumberBadge value={3} />
        <NumberBadge value={12} />
        <NumberBadge value={4} prefix="×" />
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="bg-card relative flex w-72 flex-col gap-2 border border-border p-4">
          <button
            type="button"
            onClick={() => setOpened((n) => n + 1)}
            className="cursor-pointer text-left text-base font-semibold after:absolute after:inset-0"
          >
            Straw Hat Rush
          </button>
          <div className="relative flex gap-2 self-start">
            <ColorBadge color="Red" />
            <ColorBadge color="Green" />
            <DeckStatusBadge
              totalCards={cards}
              problems={deckProblems(cards, hasBannedCard)}
            />
          </div>
          <p className="text-content-tertiary text-sm">
            Tile opened {opened} times
          </p>
        </div>
        <Button size="md" onClick={() => setCards((n) => Math.min(50, n + 6))}>
          Add 6 cards
        </Button>
        <Button size="md" onClick={() => setHasBannedCard(false)}>
          Remove banned card
        </Button>
      </div>
    </Section>
  );
}
