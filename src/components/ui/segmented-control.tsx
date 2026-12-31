"use client";

import { ToggleGroup } from "radix-ui";
import { cn } from "@/lib/utils";

/** A 36px switch between a few views. Exactly one is always on. */
export function SegmentedControl<Value extends string>({
  value,
  onValueChange,
  options,
  className,
  "aria-label": label,
}: {
  value: Value;
  onValueChange: (value: Value) => void;
  options: readonly { value: Value; label: string }[];
  className?: string;
  "aria-label": string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label={label}
      value={value}
      // Pressing the one that is on would turn it off; keep it.
      onValueChange={(next) => next && onValueChange(next as Value)}
      className={cn(
        "border-border flex h-9 overflow-hidden rounded-md border",
        className
      )}
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className="text-content-secondary hover:text-content-primary data-[state=on]:bg-secondary data-[state=on]:text-content-primary focus-visible:outline-border-focus min-w-0 flex-1 cursor-pointer px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2"
        >
          {option.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
