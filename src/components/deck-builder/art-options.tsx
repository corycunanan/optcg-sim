"use client";

import type { Dispatch } from "react";
import { DEFAULT_DON_IMG } from "@/components/game/board-layout/constants";
import { DEFAULT_SLEEVE_IMG } from "@/components/game/card/card-back";
import {
  DON_BACK_OPTIONS,
  DON_OPTIONS,
  SLEEVE_OPTIONS,
} from "@/lib/deck-builder/customization";
import type {
  DeckBuilderAction,
  DeckBuilderState,
} from "@/lib/deck-builder/state";
import { cn } from "@/lib/utils";
import type { DeckSide } from "./deck-column";

/** "Assortment 3 - Uta" from the image's file name. */
function optionName(imageUrl: string): string {
  const file = decodeURIComponent(imageUrl.split("/").at(-1) ?? "");
  return file.replace(/\.\w+$/, "").trim();
}

/**
 * The left column while the deck column shows DON!! cards or backs: one grid
 * to pick from (docs/design/CARDS-AND-DECKS-SPEC.md §10.6).
 */
export function ArtOptions({
  side,
  state,
  dispatch,
}: {
  side: DeckSide;
  state: Pick<DeckBuilderState, "sleeveUrl" | "donArtUrl" | "donBackUrl">;
  dispatch: Dispatch<DeckBuilderAction>;
}) {
  if (side.face === "front") {
    return (
      <OptionGrid
        label="DON!! art"
        options={DON_OPTIONS}
        defaultUrl={DEFAULT_DON_IMG}
        selectedUrl={state.donArtUrl}
        onSelect={(donArtUrl) => dispatch({ type: "SET_DON_ART", donArtUrl })}
      />
    );
  }
  if (side.deck === "main") {
    return (
      <OptionGrid
        label="Card backs"
        options={SLEEVE_OPTIONS}
        defaultUrl={DEFAULT_SLEEVE_IMG}
        selectedUrl={state.sleeveUrl}
        onSelect={(sleeveUrl) => dispatch({ type: "SET_SLEEVE", sleeveUrl })}
      />
    );
  }
  return (
    <OptionGrid
      label="DON!! backs"
      options={DON_BACK_OPTIONS}
      defaultUrl={null}
      selectedUrl={state.donBackUrl}
      onSelect={(donBackUrl) => dispatch({ type: "SET_DON_BACK", donBackUrl })}
    />
  );
}

function OptionGrid({
  label,
  options,
  defaultUrl,
  selectedUrl,
  onSelect,
}: {
  label: string;
  options: readonly { imageUrl: string }[];
  /** The game's own image, or null for the plain DON!! back. */
  defaultUrl: string | null;
  selectedUrl: string | null;
  onSelect: (imageUrl: string | null) => void;
}) {
  // The default is always first, so it isn't listed again further down.
  const others = options.filter((option) => option.imageUrl !== defaultUrl);
  const isDefault = selectedUrl === null || selectedUrl === defaultUrl;

  return (
    <div
      key={label}
      role="group"
      aria-label={label}
      className="grid h-full auto-rows-max grid-cols-2 gap-4 overflow-y-auto px-6 py-5 sm:grid-cols-3 lg:grid-cols-4"
    >
      <Option
        name="Default"
        imageUrl={defaultUrl}
        isSelected={isDefault}
        onSelect={() => !isDefault && onSelect(null)}
      />
      {others.map(({ imageUrl }) => (
        <Option
          key={imageUrl}
          name={optionName(imageUrl)}
          imageUrl={imageUrl}
          isSelected={imageUrl === selectedUrl}
          onSelect={() => imageUrl !== selectedUrl && onSelect(imageUrl)}
        />
      ))}
    </div>
  );
}

function Option({
  name,
  imageUrl,
  isSelected,
  onSelect,
}: {
  name: string;
  imageUrl: string | null;
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={isSelected}
      onClick={onSelect}
      className={cn(
        "group/option aspect-card rounded-card bg-card focus-visible:outline-border-focus relative w-full cursor-pointer shadow-sm focus-visible:outline-2 focus-visible:outline-offset-4",
        isSelected && "ring-primary ring-offset-background ring-2 ring-offset-2"
      )}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="rounded-card size-full object-cover"
        />
      ) : (
        <span className="bg-gb-board-dark border-gb-accent-amber/40 text-gb-accent-amber/70 font-display rounded-card absolute inset-0 flex items-center justify-center border text-base">
          DON!!
        </span>
      )}
      <span
        aria-hidden
        className="bg-card-hover-shade rounded-card absolute inset-0 opacity-0 transition-opacity duration-150 ease-out group-hover/option:opacity-100"
      />
    </button>
  );
}
