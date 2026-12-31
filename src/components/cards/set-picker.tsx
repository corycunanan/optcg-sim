"use client";

import {
  useEffect,
  useId,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { Check, ChevronDown, Minus } from "lucide-react";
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
  const id = useId();
  const [ordered] = useState(() => orderSets(options, selected));
  const [query, setQuery] = useState("");
  // Row 0 is Select all, sets follow. -1: nothing is highlighted.
  const [active, setActive] = useState(-1);
  // Space types a space until the arrow keys have moved to a row.
  const [navigated, setNavigated] = useState(false);

  const listed = filterSets(ordered, query);
  const pickedCount = listed.filter((s) =>
    selected.includes(s.setLabel)
  ).length;
  const allPicked = listed.length > 0 && pickedCount === listed.length;
  const optionId = (row: number) => `${id}-option-${row}`;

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
  const pick = (row: number) => {
    if (row === 0) toggleAll();
    else if (row > 0) toggle(listed[row - 1].setLabel);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || listed.length === 0) return;
    const rows = listed.length + 1;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const next =
        event.key === "ArrowDown"
          ? (active + 1) % rows
          : (Math.max(active, 0) - 1 + rows) % rows;
      setActive(next);
      setNavigated(true);
    } else if (event.key === "Enter" || (event.key === " " && navigated)) {
      pick(active);
    } else {
      return;
    }
    event.preventDefault();
  };

  const activeId = active >= 0 ? optionId(active) : undefined;
  useEffect(() => {
    if (activeId) {
      document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [activeId]);

  return (
    <>
      <div className="p-2">
        <input
          role="combobox"
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={activeId}
          aria-label="Find a set"
          placeholder="Find a set"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            const text = event.target.value;
            setQuery(text);
            setNavigated(false);
            // Enter picks the first match while typing.
            const hasMatch =
              text.trim() !== "" && filterSets(ordered, text).length > 0;
            setActive(hasMatch ? 1 : -1);
          }}
          onKeyDown={onKeyDown}
          className="border-border-strong bg-muted placeholder:text-content-tertiary focus-visible:outline-border-focus h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-1"
        />
      </div>
      {listed.length === 0 && (
        <p role="status" className="text-content-tertiary px-3 pb-3 text-sm">
          No sets match
        </p>
      )}
      <div
        id={`${id}-list`}
        role="listbox"
        aria-label="Sets"
        aria-multiselectable
        hidden={listed.length === 0}
      >
        <SetRow
          id={optionId(0)}
          checked={allPicked || (pickedCount > 0 && "mixed")}
          active={active === 0}
          onPick={toggleAll}
          className="border-border h-10 border-y"
        >
          {allPicked ? "Unselect all" : "Select all"}
        </SetRow>
        <div role="presentation" className="max-h-63 overflow-y-auto">
          {listed.map((set, index) => (
            <SetRow
              key={set.setLabel}
              id={optionId(index + 1)}
              checked={selected.includes(set.setLabel)}
              active={active === index + 1}
              onPick={() => toggle(set.setLabel)}
              className="h-9"
            >
              <span className="shrink-0">{set.setLabel}</span>
              <span className="text-content-tertiary truncate">
                {set.setName}
              </span>
            </SetRow>
          ))}
        </div>
      </div>
    </>
  );
}

function SetRow({
  id,
  checked,
  active,
  onPick,
  className,
  children,
}: {
  id: string;
  checked: boolean | "mixed";
  active: boolean;
  onPick: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      role="option"
      // The checks are what is picked; the highlight is where the keys are.
      aria-selected={active}
      aria-checked={checked}
      // Keep the focus, and so the keyboard, in the "Find a set" input.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPick}
      className={cn(
        "hover:bg-surface-2 flex cursor-pointer items-center gap-2 px-3 text-sm",
        active && "bg-surface-2",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-md border",
          checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border-strong"
        )}
      >
        {checked === "mixed" && <Minus className="size-3" />}
        {checked === true && <Check className="size-3" />}
      </span>
      {children}
    </div>
  );
}
