"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Eye } from "lucide-react";
import { DropdownMenu as Menu } from "radix-ui";
import { ColorBadge } from "@/components/cards/color-badge";
import { DeckBuilderLink } from "@/components/deck-builder/deck-builder-link";
import { DeckStatusBadge } from "@/components/decks/deck-status-badge";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SegmentedControl,
} from "@/components/ui";
import { editDeckAddress } from "@/lib/deck-builder/builder-address";
import type { DeckPageData } from "@/lib/decks/deck-page";
import {
  DECK_LAYOUTS,
  type DeckLayout,
  type DeckPreview,
} from "@/lib/decks/deck-preview";
import { cn } from "@/lib/utils";
import { DECK_MENU_CLASS, DECK_MENU_ROW_CLASS } from "./deck-menu-classes";

export type CardSide = "front" | "back";

const SIDES = [
  { value: "front", label: "Front" },
  { value: "back", label: "Back" },
] as const;

/** The deck page's header (docs/design/CARDS-AND-DECKS-SPEC.md §9.1). */
export function DeckPageHeader({
  deck,
  side,
  onSideChange,
  preview,
  onPreviewChange,
  settings,
}: {
  deck: Pick<DeckPageData, "id" | "name" | "totalCards" | "problems"> & {
    leader: Pick<DeckPageData["leader"], "tooltip">;
  };
  side: CardSide;
  onSideChange: (side: CardSide) => void;
  preview: DeckPreview;
  onPreviewChange: (preview: DeckPreview) => void;
  settings: ReactNode;
}) {
  return (
    <header className="bg-background border-border flex flex-wrap items-center gap-x-3 gap-y-4 border-b p-4 @min-[40rem]/page:gap-4 @min-[40rem]/page:p-8 @5xl/page:sticky @5xl/page:top-0 @5xl/page:z-30 @5xl/page:flex-nowrap">
      <div className="flex min-w-0 basis-full items-center gap-4 @5xl/page:flex-1 @5xl/page:basis-0">
        <Button asChild size="icon-md" elevation="flat" className="shrink-0">
          <Link
            href="/decks"
            aria-label="Back to your decks"
            title="Back to your decks"
          >
            <ChevronLeft />
          </Link>
        </Button>
        <div className="flex min-w-0 flex-col gap-2">
          <h1
            title={deck.name}
            className="font-display text-content-primary truncate text-3xl"
          >
            {deck.name}
          </h1>
          <div className="flex flex-wrap gap-2">
            {deck.leader.tooltip.color.map((color) => (
              <ColorBadge key={color} color={color} />
            ))}
            <DeckStatusBadge
              totalCards={deck.totalCards}
              problems={deck.problems}
            />
          </div>
        </div>
      </div>
      <SegmentedControl
        aria-label="Card side"
        value={side}
        onValueChange={onSideChange}
        options={SIDES}
        className="w-40"
      />
      <PreviewMenu preview={preview} onPreviewChange={onPreviewChange} />
      {settings}
      <Button asChild variant="gold" size="md" elevation="flat">
        <DeckBuilderLink href={editDeckAddress(deck.id)}>
          Edit deck
        </DeckBuilderLink>
      </Button>
    </header>
  );
}

/** How the cards are laid out. It stays open, so the page shows each choice. */
function PreviewMenu({
  preview,
  onPreviewChange,
}: {
  preview: DeckPreview;
  onPreviewChange: (preview: DeckPreview) => void;
}) {
  const keepOpen = (event: Event) => event.preventDefault();

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-md"
          elevation="flat"
          aria-label="Preview"
          title="Preview"
        >
          <Eye />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={DECK_MENU_CLASS}>
        <Menu.RadioGroup
          aria-label="Card layout"
          value={preview.layout}
          onValueChange={(layout) =>
            onPreviewChange({ ...preview, layout: layout as DeckLayout })
          }
        >
          <DropdownMenuLabel className="text-content-tertiary px-3 py-1">
            Card layout
          </DropdownMenuLabel>
          {DECK_LAYOUTS.map(({ value, label }) => (
            <Menu.RadioItem
              key={value}
              value={value}
              onSelect={keepOpen}
              className={cn(
                DECK_MENU_ROW_CLASS,
                "data-[state=checked]:bg-accent-soft"
              )}
            >
              {label}
              <Menu.ItemIndicator>
                <Check className="text-gold-600 size-4" strokeWidth={3} />
              </Menu.ItemIndicator>
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
        <DropdownMenuSeparator className="mx-0" />
        <Menu.CheckboxItem
          checked={preview.showDon}
          onCheckedChange={(showDon) =>
            onPreviewChange({ ...preview, showDon: showDon === true })
          }
          onSelect={keepOpen}
          className={cn(DECK_MENU_ROW_CLASS, "group")}
        >
          Show DON!! cards
          <span
            aria-hidden
            className="border-border-strong group-data-[state=checked]:border-accent-fill-border group-data-[state=checked]:bg-primary group-data-[state=checked]:text-primary-foreground flex size-4 items-center justify-center rounded-md border"
          >
            <Menu.ItemIndicator>
              <Check className="size-3" strokeWidth={3} />
            </Menu.ItemIndicator>
          </span>
        </Menu.CheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
