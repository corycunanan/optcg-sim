"use client";

import { Check, Image as ImageIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import { CardTileControl } from "./card-tile";

export interface CardArt {
  id: string;
  label: string;
  imageUrl: string;
}

const ORIGINAL = "original";

/**
 * The art picker in a tile's top corner (docs/design/CARDS-AND-DECKS-SPEC.md
 * §6.3). `null` is the card's original art. Cards with one art have no picker.
 */
export function CardArtMenu({
  cardName,
  baseImageUrl,
  variants,
  selectedUrl,
  onSelect,
  open,
  onOpenChange,
}: {
  cardName: string;
  baseImageUrl: string;
  variants: readonly CardArt[];
  selectedUrl: string | null;
  onSelect: (url: string | null) => void;
  open?: boolean;
  /** Pass this on to the tile's `menuOpen`. */
  onOpenChange?: (open: boolean) => void;
}) {
  if (variants.length === 0) return null;

  const arts: CardArt[] = [
    { id: ORIGINAL, label: "Original", imageUrl: baseImageUrl },
    ...variants,
  ];
  const picked = variants.findIndex((art) => art.imageUrl === selectedUrl) + 1;
  const position = `${picked + 1}/${arts.length}`;

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} modal={false}>
      <DropdownMenuTrigger asChild>
        <CardTileControl
          aria-label={`Art ${position} of ${cardName}: ${arts[picked].label}`}
        >
          <ImageIcon aria-hidden />
          <span className="tabular-nums">{position}</span>
        </CardTileControl>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="border-border-strong max-h-80 w-48 p-0"
        // A dialog blocks scrolling outside itself; the menu renders outside.
        onWheel={(event) => event.stopPropagation()}
        onTouchMove={(event) => event.stopPropagation()}
      >
        <DropdownMenuRadioGroup
          value={arts[picked].id}
          onValueChange={(id) => {
            const art = arts.find((option) => option.id === id);
            onSelect(!art || art.id === ORIGINAL ? null : art.imageUrl);
          }}
        >
          {arts.map((art) => (
            <DropdownMenuPrimitive.RadioItem
              key={art.id}
              value={art.id}
              className="focus:bg-surface-2 flex h-11 cursor-pointer items-center gap-3 px-3 text-sm outline-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={art.imageUrl}
                alt=""
                loading="lazy"
                className="bg-muted aspect-card rounded-card w-5.5 shrink-0 object-cover"
              />
              <span className="min-w-0 flex-1 truncate">{art.label}</span>
              <DropdownMenuPrimitive.ItemIndicator>
                <Check className="text-gold-500 size-4" aria-hidden />
              </DropdownMenuPrimitive.ItemIndicator>
            </DropdownMenuPrimitive.RadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
