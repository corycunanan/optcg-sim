"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { ListFilter } from "lucide-react";
import {
  Button,
  Checkbox,
  NumberBadge,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui";
import { COLORS, COLOR_SWATCH_CLASSES } from "@/lib/cards/colors-ui";
import { cn } from "@/lib/utils";

export interface CardFilters {
  types: readonly string[];
  colors: readonly string[];
  costs: readonly string[];
}

export const NO_FILTERS: CardFilters = { types: [], colors: [], costs: [] };

export function countFilters(filters: CardFilters): number {
  return filters.types.length + filters.colors.length + filters.costs.length;
}

const TYPES = ["Character", "Event", "Stage"];
const COSTS = Array.from({ length: 11 }, (_, cost) => String(cost));

/** One menu for every filter of the builder's card search (spec §10.4). */
export function CardFiltersButton({
  filters,
  onChange,
  leaderColors,
}: {
  filters: CardFilters;
  onChange: (filters: CardFilters) => void;
  leaderColors: readonly string[];
}) {
  const count = countFilters(filters);
  const toggle = (group: keyof CardFilters, option: string) => {
    const picked = filters[group];
    onChange({
      ...filters,
      [group]: picked.includes(option)
        ? picked.filter((other) => other !== option)
        : [...picked, option],
    });
  };
  const row = (
    group: keyof CardFilters,
    option: string,
    label: ReactNode = option,
    disabled = false
  ) => (
    <FilterRow
      key={option}
      checked={filters[group].includes(option)}
      disabled={disabled}
      onToggle={() => toggle(group, option)}
    >
      {label}
    </FilterRow>
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="icon-md"
          aria-label={count > 0 ? `Filters, ${count} picked` : "Filters"}
          className={cn(
            "relative",
            count > 0 &&
              "border-gold-500 bg-accent-soft hover:border-gold-500 hover:bg-accent-soft"
          )}
        >
          <ListFilter aria-hidden />
          <NumberBadge value={count} className="absolute -top-2 -right-2" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Filters"
        onKeyDown={moveBetweenRows}
        className="border-border-strong flex w-72 flex-row gap-0 p-0 py-3"
      >
        <div className="flex flex-1 flex-col gap-4">
          <FilterGroup label="Type">
            {TYPES.map((type) => row("types", type))}
          </FilterGroup>
          <FilterGroup label="Color">
            {COLORS.map((color) =>
              row(
                "colors",
                color,
                <>
                  <span
                    aria-hidden
                    className={cn(
                      "size-3 shrink-0 rounded border",
                      COLOR_SWATCH_CLASSES[color]
                    )}
                  />
                  {color}
                </>,
                !leaderColors.includes(color)
              )
            )}
          </FilterGroup>
        </div>
        <FilterGroup label="Cost" className="border-border flex-1 border-l">
          {COSTS.map((cost) => row("costs", cost))}
        </FilterGroup>
      </PopoverContent>
    </Popover>
  );
}

function FilterGroup({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className={className}>
      <p aria-hidden className="px-4 pb-2 text-sm font-semibold">
        {label}
      </p>
      {children}
    </div>
  );
}

function FilterRow({
  checked,
  disabled,
  onToggle,
  children,
}: {
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex h-8 items-center gap-2 px-4 text-sm",
        disabled
          ? "text-content-disabled cursor-not-allowed"
          : "hover:bg-surface-2 cursor-pointer",
        checked && "bg-accent-soft"
      )}
    >
      <Checkbox
        checked={checked}
        disabled={disabled}
        onCheckedChange={onToggle}
      />
      {children}
    </label>
  );
}

function moveBetweenRows(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const rows = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      "[role=checkbox]:not(:disabled)"
    ),
  ];
  const at = rows.findIndex((row) => row === document.activeElement);
  rows[(at + step + rows.length) % rows.length]?.focus();
}
