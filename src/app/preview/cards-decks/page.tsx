"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Image as ImageIcon } from "lucide-react";
import { CardSearchBar } from "@/components/cards/card-search-bar";
import { CardTile, CardTileControl } from "@/components/cards/card-tile";
import { ColorBadge } from "@/components/cards/color-badge";
import { DeckStatusBadge } from "@/components/decks/deck-status-badge";
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  NumberBadge,
  Popover,
  PopoverContent,
  PopoverTrigger,
  TooltipProvider,
} from "@/components/ui";
import { toTooltipCard, type TooltipCardRow } from "@/lib/cards/tooltip-card";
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
        <SearchSection />
        <TilesSection />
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
        <div className="bg-card border-border relative flex w-72 flex-col gap-2 border p-4">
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

const SETS = [
  ...sampleSets("OP", 18),
  ...sampleSets("ST", 36),
  ...sampleSets("EB", 5),
  ...sampleSets("PRB", 2),
  { setLabel: "P", setName: "Promotion cards" },
];

function sampleSets(prefix: string, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    setLabel: `${prefix}-${String(i + 1).padStart(2, "0")}`,
    setName: `Sample set ${i + 1}`,
  }));
}

function SearchSection() {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const bar = (
    <CardSearchBar
      value={query}
      onSearch={setQuery}
      sets={{ options: SETS, selected, onChange: setSelected }}
    />
  );

  return (
    <Section title="Search bar">
      {bar}
      <div className="flex items-center gap-3 pt-3">
        <p className="text-content-tertiary text-sm">
          Searching for: {query || "nothing"}
        </p>
        <Button size="md" onClick={() => setQuery("")}>
          Clear search
        </Button>
        <Dialog>
          <DialogTrigger asChild>
            <Button size="md">Open in a dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Search bar in a dialog</DialogTitle>
            {bar}
          </DialogContent>
        </Dialog>
      </div>
    </Section>
  );
}

const EFFECTS = [
  "[On Play] Look at 5 cards from the top of your deck; reveal up to 1 {Straw Hat Crew} type card and add it to your hand.",
  "[Blocker]\n[On K.O.] Draw 1 card.",
  "[Activate: Main] [Once Per Turn] Give up to 1 of your Characters +1000 power during this turn.",
];

/** Sample rows on art that ships with the repo; the text is made up. */
const TILES: TooltipCardRow[] = Array.from({ length: 10 }, (_, i) => ({
  id: `TEST-${String(i + 1).padStart(3, "0")}`,
  name: `Sample Card ${i + 1}`,
  type: "Character",
  color: [COLORS[i % COLORS.length]],
  cost: (i % 9) + 1,
  power: ((i % 9) + 1) * 1000,
  counter: 1000,
  life: null,
  attribute: ["Slash"],
  traits: ["Straw Hat Crew"],
  effectText: EFFECTS[i % EFFECTS.length],
  triggerText: null,
  // The last tile has no image, to show the fallback.
  imageUrl: i === 9 ? "/missing.png" : `/images/cards/image%20${i + 1}.png`,
}));

function TilesSection() {
  const [flipped, setFlipped] = useState(false);
  const [repeat, setRepeat] = useState(1);

  return (
    <Section title="Card tile">
      <div className="flex gap-3">
        <Button size="md" onClick={() => setFlipped((value) => !value)}>
          {flipped ? "Show fronts" : "Show backs"}
        </Button>
        <Button size="md" onClick={() => setRepeat((n) => (n === 1 ? 30 : 1))}>
          {repeat === 1 ? "Show 300 tiles" : "Show 10 tiles"}
        </Button>
      </div>
      <TooltipProvider>
        <div className="grid grid-cols-2 gap-5 lg:grid-cols-5">
          {Array.from({ length: repeat }, (_, round) =>
            TILES.map((card, index) => (
              <PreviewTile
                key={`${round}-${card.id}`}
                card={card}
                index={index}
                // As on the Cards page, a long grid doesn't flip.
                canFlip={repeat === 1}
                faceDown={repeat === 1 && flipped}
              />
            ))
          )}
        </div>
        <p className="text-content-secondary text-sm">
          On the deck page: a count from two copies, and nothing to click.
        </p>
        <div className="grid grid-cols-4 gap-5 lg:grid-cols-8">
          {TILES.slice(0, 4).map((card, index) => (
            <CardTile
              key={card.id}
              name={card.name}
              cardId={card.id}
              imageUrl={card.imageUrl}
              tooltip={toTooltipCard(card)}
              copies={index + 1}
              copiesStyle="times"
            />
          ))}
        </div>
      </TooltipProvider>
    </Section>
  );
}

function PreviewTile({
  card,
  index,
  canFlip,
  faceDown,
}: {
  card: TooltipCardRow;
  index: number;
  canFlip: boolean;
  faceDown: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copies, setCopies] = useState(index % 3);

  return (
    <CardTile
      name={card.name}
      cardId={card.id}
      imageUrl={card.imageUrl}
      tooltip={toTooltipCard(card)}
      tooltipSide={index % 5 >= 3 ? "left" : "right"}
      onActivate={() => setCopies((n) => Math.min(4, n + 1))}
      copies={copies}
      menuOpen={menuOpen}
      dimmedReason={index === 7 ? "breaks a deck rule" : undefined}
      back={canFlip ? {} : undefined}
      faceDown={faceDown}
      topControl={
        <CardTileControl aria-label="Change art">
          <ImageIcon aria-hidden />
          1/3
        </CardTileControl>
      }
      bottomControl={
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger asChild>
            <CardTileControl className="w-full justify-between">
              <span className="truncate">Add to deck</span>
              <ChevronDown aria-hidden />
            </CardTileControl>
          </PopoverTrigger>
          <PopoverContent align="start" className="border-border-strong">
            A menu goes here.
          </PopoverContent>
        </Popover>
      }
    />
  );
}
