"use client";

import type { ComponentProps, ReactNode } from "react";
import { RadioGroup } from "radix-ui";
import { cn } from "@/lib/utils";

interface SegmentedControlProps<T extends string> extends Omit<
  ComponentProps<typeof RadioGroup.Root>,
  "value" | "defaultValue" | "onValueChange" | "children"
> {
  "aria-label": string;
  value: T;
  onValueChange: (value: T) => void;
  options: readonly { value: T; label: ReactNode }[];
}

/**
 * A 36px switch between a few choices, all segments equally wide. Left and
 * Right change the choice (docs/design/CARDS-AND-DECKS-SPEC.md §5.5, §13).
 */
export function SegmentedControl<T extends string>({
  options,
  onValueChange,
  className,
  ...props
}: SegmentedControlProps<T>) {
  return (
    <RadioGroup.Root
      {...props}
      data-slot="segmented-control"
      orientation="horizontal"
      onValueChange={(value) => onValueChange(value as T)}
      className={cn(
        "border-border inline-grid h-9 shrink-0 auto-cols-fr grid-flow-col overflow-hidden rounded-md border",
        className
      )}
    >
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          className="text-content-secondary hover:text-content-primary focus-visible:outline-border-focus data-[state=checked]:bg-secondary data-[state=checked]:text-content-primary cursor-pointer px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2"
        >
          {option.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
