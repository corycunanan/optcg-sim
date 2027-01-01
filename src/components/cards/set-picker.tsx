"use client";

import { useState, type SyntheticEvent } from "react";
import { ChevronDown } from "lucide-react";
import {
  OPTION_SEARCH_CLASS,
  OptionRow,
  useOptionKeys,
} from "@/components/ui/option-list";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  describeSets,
  filterSets,
  orderSets,
  type SetOption,
} from "@/lib/cards/set-options";
import { cn } from "@/lib/utils";

export interface SetPickerProps {
  options: readonly SetOption[];
  /** Picked set labels. None and all both mean every set. */
  selected: readonly string[];
  onChange: (selected: string[]) => void;
}

/** The set button inside the search bar, and its menu
 *  (docs/design/CARDS-AND-DECKS-SPEC.md §4.5). */
export function SetPicker(props: SetPickerProps) {
  const label = describeSets(props.options, props.selected);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Sets: ${label}`}
          className="hover:bg-surface-2 data-[state=open]:bg-surface-2 flex w-30 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-l-md px-3 text-sm outline-none"
        >
          <span className="truncate">{label}</span>
          <ChevronDown
            className="text-content-tertiary size-4 shrink-0"
            aria-hidden
          />
        </button>
      </PopoverTrigger>
      {/* Offsets step over the bar's border, to line up with the bar. */}
      <PopoverContent
        align="start"
        alignOffset={-1}
        sideOffset={5}
        aria-label="Sets"
        className="border-border-strong w-66 gap-0 p-0"
        onWheel={keepScrollInMenu}
        onTouchMove={keepScrollInMenu}
      >
        <SetMenu {...props} />
      </PopoverContent>
    </Popover>
  );
}

/** A dialog blocks scrolling outside itself, and the menu renders outside. */
function keepScrollInMenu(event: SyntheticEvent) {
  event.stopPropagation();
}

/** Mounts each time the menu opens, which is what fixes the order until then. */
function SetMenu({ options, selected, onChange }: SetPickerProps) {
  const [ordered] = useState(() => orderSets(options, selected));
  const [query, setQuery] = useState("");

  const listed = filterSets(ordered, query);
  const pickedCount = listed.filter((s) =>
    selected.includes(s.setLabel)
  ).length;
  const allPicked = listed.length > 0 && pickedCount === listed.length;

  const toggleAll = () => {
    const labels = listed.map((s) => s.setLabel);
    onChange(
      allPicked
        ? selected.filter((label) => !labels.includes(label))
        : [...new Set([...selected, ...labels])]
    );
  };
  const toggle = (label: string) => {
    onChange(
      selected.includes(label)
        ? selected.filter((other) => other !== label)
        : [...selected, label]
    );
  };
  // Row 0 is Select all, sets follow.
  const keys = useOptionKeys(
    listed.length === 0 ? 0 : listed.length + 1,
    (row) => (row === 0 ? toggleAll() : toggle(listed[row - 1].setLabel))
  );

  return (
    <>
      <div className="p-2">
        <input
          {...keys.comboboxProps}
          aria-label="Find a set"
          placeholder="Find a set"
          value={query}
          onChange={(event) => {
            const text = event.target.value;
            setQuery(text);
            // Enter picks the first match while typing.
            const hasMatch =
              text.trim() !== "" && filterSets(ordered, text).length > 0;
            keys.highlight(hasMatch ? 1 : -1);
          }}
          className={OPTION_SEARCH_CLASS}
        />
      </div>
      {listed.length === 0 && (
        <p role="status" className="text-content-tertiary px-3 pb-3 text-sm">
          No sets match
        </p>
      )}
      <div {...keys.listProps} aria-label="Sets" hidden={listed.length === 0}>
        <OptionRow
          {...keys.rowProps(0)}
          checked={allPicked || (pickedCount > 0 && "mixed")}
          onPick={toggleAll}
          className="border-border h-10 border-y"
        >
          {allPicked ? "Unselect all" : "Select all"}
        </OptionRow>
        <div role="presentation" className="max-h-63 overflow-y-auto">
          {listed.map((set, index) => {
            const checked = selected.includes(set.setLabel);
            return (
              <OptionRow
                key={set.setLabel}
                {...keys.rowProps(index + 1)}
                checked={checked}
                onPick={() => toggle(set.setLabel)}
                className={cn("h-9", checked && "bg-accent-soft")}
              >
                <span className="shrink-0">{set.setLabel}</span>
                <span className="text-content-tertiary truncate">
                  {set.setName}
                </span>
              </OptionRow>
            );
          })}
        </div>
      </div>
    </>
  );
}
