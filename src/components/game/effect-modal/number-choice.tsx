"use client";

import React, { useId } from "react";
import { GameButton } from "../game-button";

export interface NumberOption {
  id: string;
  value: number;
  disabled?: boolean;
}

/**
 * "Choose a number": one button per value in the modal (Prompt Spec §6.6).
 * A click commits.
 */
export function NumberChoiceRow({
  options,
  onSelect,
}: {
  options: NumberOption[];
  onSelect: (option: NumberOption) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Numbers"
      className="flex flex-wrap gap-2"
      data-testid="number-choice-row"
    >
      {options.map((option) => (
        <GameButton
          key={option.id}
          data-action={`choice-${option.id}`}
          variant="secondary"
          disabled={option.disabled}
          onClick={() => onSelect(option)}
          className="size-12 p-0 text-lg font-bold tabular-nums focus-visible:ring-4"
        >
          {option.value}
        </GameButton>
      ))}
    </div>
  );
}

/**
 * A range too wide for one button per value: a number input, committed with
 * the modal's Confirm (or Enter in the field).
 */
export function NumberChoiceInput({
  options,
  value,
  onChange,
  onSubmit,
}: {
  options: NumberOption[];
  value: number | null;
  onChange: (value: number | null) => void;
  onSubmit: () => void;
}) {
  const inputId = useId();
  const values = options.map((option) => option.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step =
    values.length > 1 ? Math.abs(values[1] - values[0]) || 1 : 1;
  return (
    <div className="flex items-center gap-3" data-testid="number-choice-input">
      <label htmlFor={inputId} className="text-gb-text-subtle text-base">
        {`From ${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")}`}
      </label>
      <input
        id={inputId}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={step}
        value={value ?? ""}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === "" ? null : Number(next));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onSubmit();
          }
        }}
        className="border-gb-border-strong bg-gb-surface-raised text-gb-text-bright focus-visible:ring-gb-accent-blue h-12 w-40 rounded-md border px-3 text-lg tabular-nums outline-none focus-visible:ring-4"
      />
    </div>
  );
}
