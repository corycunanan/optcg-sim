"use client";

import {
  useEffect,
  useId,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Check, Minus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Lists where several options can be picked, with a checkbox on every row
 * (docs/design/CARDS-AND-DECKS-SPEC.md §4.4, §5.3 and §5.4). Focus stays on the
 * search box, or on the list itself when it has none, and Up and Down move a
 * highlight through the rows.
 */

export const OPTION_SEARCH_CLASS =
  "border-border-strong bg-muted placeholder:text-content-tertiary focus-visible:outline-border-focus h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-1";

/** Keyboard and ARIA wiring for `count` option rows. */
export function useOptionKeys(count: number, onPick: (row: number) => void) {
  const id = useId();
  // -1: nothing is highlighted.
  const [active, setActive] = useState(-1);
  // In a search box, Space types until the arrow keys have moved to a row.
  const [navigated, setNavigated] = useState(false);
  const optionId = (row: number) => `${id}-option-${row}`;
  const activeId = active >= 0 && active < count ? optionId(active) : undefined;

  useEffect(() => {
    if (activeId) {
      document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [activeId]);

  const highlight = (row: number) => {
    setActive(row);
    setNavigated(false);
  };
  const onKeyDown = (event: KeyboardEvent, spacePicks: boolean) => {
    if (event.nativeEvent.isComposing || count === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      setActive(
        event.key === "ArrowDown"
          ? (active + 1) % count
          : (Math.max(active, 0) - 1 + count) % count
      );
      setNavigated(true);
    } else if (event.key === "Enter" || (event.key === " " && spacePicks)) {
      if (activeId) onPick(active);
    } else {
      return;
    }
    event.preventDefault();
  };

  return {
    highlight,
    /** For the search box above the list. */
    comboboxProps: {
      role: "combobox",
      "aria-expanded": true,
      "aria-controls": `${id}-list`,
      "aria-activedescendant": activeId,
      autoComplete: "off",
      spellCheck: false,
      onKeyDown: (event: KeyboardEvent) => onKeyDown(event, navigated),
    } as const,
    listProps: {
      id: `${id}-list`,
      role: "listbox",
      "aria-multiselectable": true,
    } as const,
    /** For a list without a search box, which takes the focus itself. */
    focusableListProps: {
      tabIndex: 0,
      "aria-activedescendant": activeId,
      onFocus: () => {
        if (active < 0) setActive(0);
      },
      onKeyDown: (event: KeyboardEvent) => onKeyDown(event, true),
    } as const,
    rowProps: (row: number) => ({
      id: optionId(row),
      active: row === active,
    }),
  };
}

export function OptionRow({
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
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      role="option"
      // The checks are what is picked; the highlight is where the keys are.
      aria-selected={active}
      aria-checked={checked}
      // Keep the focus, and so the keyboard, where it is.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPick}
      className={cn(
        "flex cursor-pointer items-center gap-2 px-3 text-sm",
        className,
        "hover:bg-surface-2",
        active && "bg-surface-2"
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

export interface OptionListItem {
  value: string;
  label: string;
  /** Shown before the label. Decorative. */
  icon?: ReactNode;
  /** Shown at the right end, such as a count. */
  detail?: ReactNode;
}

export interface OptionListProps {
  /** Names the list for screen readers. */
  label: string;
  options: readonly OptionListItem[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  /** Adds a search box with this text, such as "Find a trait". */
  searchLabel?: string;
  /**
   * "menu" sits in a popover and grows to seven rows. "panel" is always open,
   * fills the height it is given, and brings picks to the top whenever its
   * search text changes.
   */
  variant?: "menu" | "panel";
}

export function OptionList({
  label,
  options,
  selected,
  onChange,
  searchLabel,
  variant = "menu",
}: OptionListProps) {
  const panel = variant === "panel";
  const [query, setQuery] = useState("");
  const [onTop, setOnTop] = useState<readonly string[]>([]);

  const matching = matchOptions(options, query);
  const listed = [
    ...matching.filter(({ value }) => onTop.includes(value)),
    ...matching.filter(({ value }) => !onTop.includes(value)),
  ];
  const toggle = (value: string) => {
    onChange(
      selected.includes(value)
        ? selected.filter((other) => other !== value)
        : [...selected, value]
    );
  };
  const keys = useOptionKeys(listed.length, (row) => toggle(listed[row].value));

  const search = (text: string) => {
    setQuery(text);
    if (panel) setOnTop(selected);
    // Enter picks the first match while typing.
    const hasMatch = text.trim() !== "" && matchOptions(options, text).length;
    keys.highlight(hasMatch ? 0 : -1);
  };

  return (
    <>
      {searchLabel && (
        <div className={cn("relative", panel ? "px-5 pb-2" : "p-2")}>
          {panel && (
            <Search
              aria-hidden
              className="text-content-tertiary pointer-events-none absolute top-2.5 left-8 size-4"
            />
          )}
          <input
            {...keys.comboboxProps}
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={query}
            onChange={(event) => search(event.target.value)}
            onKeyDown={(event) => {
              if (panel && event.key === "Escape" && query) {
                event.preventDefault();
                event.stopPropagation();
                search("");
              } else {
                keys.comboboxProps.onKeyDown(event);
              }
            }}
            className={cn(OPTION_SEARCH_CLASS, panel && "px-9")}
          />
          {panel && query && (
            <button
              type="button"
              aria-label="Clear text"
              onClick={(event) => {
                search("");
                event.currentTarget.parentElement
                  ?.querySelector("input")
                  ?.focus();
              }}
              className="text-content-tertiary hover:text-content-primary focus-visible:outline-border-focus absolute top-0.5 right-6 flex size-8 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
      )}
      {listed.length === 0 && (
        <p
          role="status"
          className={cn(
            "text-content-tertiary pb-3 text-sm",
            panel ? "px-5" : "px-3"
          )}
        >
          No matches
        </p>
      )}
      <div
        {...keys.listProps}
        {...(searchLabel
          ? // Browsers make a scroll area a tab stop; the search box is enough.
            { tabIndex: -1 }
          : keys.focusableListProps)}
        aria-label={label}
        hidden={listed.length === 0}
        className={cn(
          "overflow-y-auto overscroll-contain outline-none",
          panel ? "min-h-0 flex-1 pb-3" : "max-h-63"
        )}
      >
        {listed.map(({ value, label: text, icon, detail }, index) => {
          const checked = selected.includes(value);
          return (
            <OptionRow
              key={value}
              {...keys.rowProps(index)}
              checked={checked}
              onPick={() => toggle(value)}
              className={
                panel
                  ? "h-8 gap-3 px-5"
                  : cn("h-9", checked && "bg-accent-soft")
              }
            >
              {icon}
              <span className="truncate">{text}</span>
              {detail !== undefined && (
                <span className="text-content-tertiary ml-auto tabular-nums">
                  {detail}
                </span>
              )}
            </OptionRow>
          );
        })}
      </div>
    </>
  );
}

function matchOptions(options: readonly OptionListItem[], query: string) {
  const text = query.trim().toLowerCase();
  if (!text) return options;
  return options.filter(({ label }) => label.toLowerCase().includes(text));
}
