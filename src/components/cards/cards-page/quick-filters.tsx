"use client";

import { ChevronDown } from "lucide-react";
import { NumberBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OptionList, type OptionListItem } from "@/components/ui/option-list";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Tooltip } from "@/components/ui/tooltip";
import {
  CARD_TYPES,
  QUICK_FILTERS,
  filterOffReason,
  type FilterPicks,
  type QuickFilter,
} from "@/lib/cards/cards-query";
import {
  COLOR_SWATCH_CLASSES,
  type CardColorName,
} from "@/lib/cards/colors-ui";
import { cn } from "@/lib/utils";

const COLOR_ORDER: readonly CardColorName[] = [
  "Red",
  "Green",
  "Blue",
  "Purple",
  "Black",
  "Yellow",
];

const plain = (value: string): OptionListItem => ({ value, label: value });

const FILTERS: Record<
  QuickFilter,
  { label: string; options: OptionListItem[]; searchLabel?: string }
> = {
  color: {
    label: "Color",
    options: COLOR_ORDER.map((color) => ({
      ...plain(color),
      icon: (
        <span
          aria-hidden
          className={cn(
            "size-3 shrink-0 rounded-md border",
            COLOR_SWATCH_CLASSES[color]
          )}
        />
      ),
    })),
  },
  type: { label: "Type", options: CARD_TYPES.map(plain) },
  cost: {
    label: "Cost",
    options: Array.from({ length: 11 }, (_, cost) => plain(String(cost))),
    searchLabel: "Find a cost",
  },
  power: {
    label: "Power",
    options: Array.from({ length: 14 }, (_, i) => plain(String(i * 1000))),
    searchLabel: "Find a power",
  },
  counter: {
    label: "Counter",
    options: [
      { value: "none", label: "None" },
      { value: "1000", label: "+1000" },
      { value: "2000", label: "+2000" },
    ],
  },
  attribute: {
    label: "Attribute",
    options: ["Slash", "Strike", "Ranged", "Special", "Wisdom"].map(plain),
  },
};

/** The row of filters under the search bar
 *  (docs/design/CARDS-AND-DECKS-SPEC.md §5.3). */
export function QuickFilters({
  picks,
  onChange,
  className,
}: {
  picks: FilterPicks;
  onChange: (filter: QuickFilter, selected: string[]) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label="Quick filters" className={className}>
      {QUICK_FILTERS.map((filter) => (
        <QuickFilterButton
          key={filter}
          filter={filter}
          selected={picks[filter]}
          offReason={filterOffReason(filter, picks.type)}
          onChange={(selected) => onChange(filter, selected)}
        />
      ))}
    </div>
  );
}

function QuickFilterButton({
  filter,
  selected,
  offReason,
  onChange,
}: {
  filter: QuickFilter;
  selected: string[];
  offReason: string | null;
  onChange: (selected: string[]) => void;
}) {
  const { label, options, searchLabel } = FILTERS[filter];

  if (offReason) {
    return (
      <Tooltip content={offReason}>
        <Button
          type="button"
          size="md"
          elevation="flat"
          // Not `disabled`: the reason has to be reachable by keyboard.
          aria-disabled
          className="text-content-disabled hover:bg-card hover:border-border shrink-0 cursor-not-allowed"
        >
          {label}
          <ChevronDown aria-hidden />
        </Button>
      </Tooltip>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="md"
          elevation="flat"
          className={cn(
            "data-[state=open]:bg-secondary shrink-0",
            selected.length > 0 && "border-gold-500 bg-accent-soft"
          )}
        >
          {label}
          <NumberBadge value={selected.length} label="picked" />
          <ChevronDown className="text-content-tertiary" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        className="border-border-strong w-54 gap-0 p-0"
      >
        <OptionList
          label={label}
          options={options}
          selected={selected}
          onChange={onChange}
          searchLabel={searchLabel}
        />
      </PopoverContent>
    </Popover>
  );
}
