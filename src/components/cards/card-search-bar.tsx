"use client";

import { useEffect, useEffectEvent, useId, useState } from "react";
import { Search } from "lucide-react";
import {
  isSubstringSearchQueryTooShort,
  MIN_SUBSTRING_SEARCH_LENGTH,
} from "@/lib/search-query";
import { cn } from "@/lib/utils";
import { SetPicker, type SetPickerProps } from "./set-picker";

const SEARCH_DELAY_MS = 300;

export interface CardSearchBarProps {
  /** The search in effect, for example from the URL. */
  value: string;
  /** A search to run, trimmed. "" removes the search. */
  onSearch: (value: string) => void;
  placeholder?: string;
  /** Adds the set button at the left end. */
  sets?: SetPickerProps;
  className?: string;
}

/**
 * The one search bar of the Cards page and the deck builder
 * (docs/design/CARDS-AND-DECKS-SPEC.md §4.5). It keeps what is being typed and
 * reports a search once typing pauses, on Enter, or on its button.
 */
export function CardSearchBar({
  value,
  onSearch,
  placeholder = "Search names, effect text and traits",
  sets,
  className,
}: CardSearchBarProps) {
  const messageId = useId();
  const [draft, setDraft] = useState(value);
  const [tooShort, setTooShort] = useState(false);
  const [knownValue, setKnownValue] = useState(value);
  /** Searches reported that `value` hasn't caught up with yet. */
  const [reported, setReported] = useState<string[]>([]);

  // `value` often returns late, through the URL. Our own searches coming back
  // must not overwrite newer typing; a change from elsewhere must show.
  if (value !== knownValue) {
    setKnownValue(value);
    const echo = reported.indexOf(value);
    if (echo >= 0) {
      setReported(reported.slice(echo + 1));
    } else {
      setReported([]);
      setDraft(value);
      setTooShort(false);
    }
  }

  const current = reported.at(-1) ?? value;

  const search = (text: string) => {
    if (text === current) return;
    setReported([...reported, text]);
    onSearch(text);
  };

  const searchAfterPause = useEffectEvent(() => {
    const text = draft.trim();
    if (text && !isSubstringSearchQueryTooShort(text)) search(text);
  });
  useEffect(() => {
    const timer = setTimeout(searchAfterPause, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  return (
    <form
      role="search"
      className={cn("relative min-w-0", className)}
      onSubmit={(event) => {
        event.preventDefault();
        // A dialog's own form must not submit along.
        event.stopPropagation();
        const text = draft.trim();
        const isShort = isSubstringSearchQueryTooShort(text);
        setTooShort(isShort);
        if (!isShort) search(text);
      }}
    >
      <div className="bg-muted border-border-strong has-[:focus-visible]:outline-border-focus flex h-9 rounded-md border has-[:focus-visible]:outline-2">
        {sets && (
          <>
            <SetPicker {...sets} />
            <span className="bg-border-strong w-px shrink-0" aria-hidden />
          </>
        )}
        <input
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          aria-label={placeholder}
          aria-describedby={tooShort ? messageId : undefined}
          placeholder={placeholder}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setTooShort(false);
            if (event.target.value.trim() === "") search("");
          }}
          className="placeholder:text-content-tertiary min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
        />
        <button
          type="submit"
          aria-label="Search"
          className="text-content-secondary hover:bg-surface-2 hover:text-content-primary border-border-strong flex w-10 shrink-0 cursor-pointer items-center justify-center rounded-r-md border-l outline-none"
        >
          <Search className="size-4" aria-hidden />
        </button>
      </div>
      {/* Over what is below, so the message moves nothing. */}
      <p
        id={messageId}
        role="status"
        className="text-content-tertiary absolute top-full left-0 pt-1 text-sm"
      >
        {tooShort && `Enter at least ${MIN_SUBSTRING_SEARCH_LENGTH} characters`}
      </p>
    </form>
  );
}
