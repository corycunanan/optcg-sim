"use client";

import { useRef } from "react";
import { Minus, Plus } from "lucide-react";
import { CardTileControl } from "@/components/cards/card-tile";
import { cn } from "@/lib/utils";

/**
 * Copies of a card, with a button at each end. With none it is one wide "Add".
 */
export function CardStepper({
  name,
  copies,
  canAdd,
  onAdd,
  onRemove,
  className,
}: {
  name: string;
  copies: number;
  canAdd: boolean;
  onAdd: () => void;
  onRemove: () => void;
  className?: string;
}) {
  const addButton = useRef<HTMLButtonElement>(null);

  return (
    <div
      role="group"
      aria-label={`${name}, ${copies} ${copies === 1 ? "copy" : "copies"}`}
      className={cn("flex w-full items-center", className)}
    >
      {copies > 0 && (
        <>
          <CardTileControl
            aria-label="Remove one copy"
            onClick={() => {
              // This button goes away with the last copy; focus must not.
              if (copies === 1) addButton.current?.focus();
              onRemove();
            }}
          >
            <Minus aria-hidden />
          </CardTileControl>
          <span
            aria-hidden
            className="text-content-inverse min-w-0 flex-1 text-center text-sm font-semibold tabular-nums"
          >
            {copies}
          </span>
        </>
      )}
      <CardTileControl
        ref={addButton}
        aria-label="Add one copy"
        disabled={!canAdd}
        onClick={onAdd}
        className={cn(copies === 0 && "flex-1 justify-center")}
      >
        {copies === 0 && "Add"}
        <Plus aria-hidden />
      </CardTileControl>
    </div>
  );
}
