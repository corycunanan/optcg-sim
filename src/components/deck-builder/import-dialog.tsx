"use client";

import { useState } from "react";
import { XIcon } from "lucide-react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { apiPost } from "@/lib/api-client";
import { getAllowedCopies } from "@/lib/deck-builder/leader-fit";
import type { DeckCardEntry, DeckLeaderEntry } from "@/lib/deck-builder/state";
import {
  DeckImportResponseSchema,
  type DeckImportResponse,
} from "@/lib/validators/cards";

type ImportResult = DeckImportResponse["data"];

const EXAMPLE = `Leader: OP01-001
4x OP01-004
3 Nami (OP01-016)`;

/** One entry per card: a list may name the same card on several lines. */
function mergeLines(cards: ImportResult["cards"]): DeckCardEntry[] {
  const entries = new Map<string, DeckCardEntry>();
  for (const { cardId, quantity, card } of cards) {
    const listed = entries.get(cardId)?.quantity ?? 0;
    entries.set(cardId, {
      cardId,
      quantity: listed + quantity,
      selectedArtUrl: null,
      card,
    });
  }
  return [...entries.values()];
}

/** Fills the deck from a pasted list (spec §11). */
export function ImportDialog({
  replaces,
  onImport,
  onClose,
}: {
  /** The deck has cards that the import will replace. */
  replaces: boolean;
  onImport: (leader: DeckLeaderEntry | null, cards: DeckCardEntry[]) => void;
  onClose: () => void;
}) {
  const returnFocus = useReturnFocus();
  const [text, setText] = useState("");
  const [isReading, setIsReading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [failed, setFailed] = useState(false);

  const entries = result ? mergeLines(result.cards) : [];
  const overLimit = entries.flatMap(({ card, cardId, quantity }) => {
    const limit = getAllowedCopies(card);
    return quantity > limit
      ? [
          `${card.name} (${cardId}): importing ${limit} of ${quantity} copies (copy limit ${limit})`,
        ]
      : [];
  });
  const total = entries.reduce(
    (sum, { card, quantity }) =>
      sum + Math.min(quantity, getAllowedCopies(card)),
    0
  );

  const read = async () => {
    setIsReading(true);
    setFailed(false);
    try {
      const { data } = await apiPost(
        "/api/decks/import",
        { text },
        DeckImportResponseSchema
      );
      setResult(data);
    } catch {
      setFailed(true);
    } finally {
      setIsReading(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={returnFocus}
        className="flex flex-col gap-0 p-0 sm:max-w-140"
      >
        <header className="border-border flex h-16 shrink-0 items-center justify-between border-b px-6">
          <DialogTitle className="font-display text-xl">
            Import Deck
          </DialogTitle>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-md" aria-label="Close">
              <XIcon />
            </Button>
          </DialogClose>
        </header>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-6 text-sm">
          <DialogDescription>
            Paste your deck list below. Supports{" "}
            <code className="bg-muted rounded px-1">4x OP01-004</code> or{" "}
            <code className="bg-muted rounded px-1">
              4 Card Name (OP01-004)
            </code>{" "}
            formats, with optional section headers.
          </DialogDescription>
          {replaces && <p>Importing replaces the cards in this deck.</p>}
          <textarea
            aria-label="Deck list"
            rows={10}
            spellCheck={false}
            placeholder={EXAMPLE}
            value={text}
            readOnly={isReading}
            onChange={(event) => {
              setText(event.target.value);
              setResult(null);
              setFailed(false);
            }}
            className="border-border-strong bg-muted placeholder:text-content-tertiary focus-visible:outline-border-focus w-full shrink-0 resize-none rounded-md border p-3 font-mono text-sm focus-visible:outline-2"
          />
          <div role="status" className="flex flex-col gap-4 empty:hidden">
            {failed && (
              <p className="text-error">
                Couldn&rsquo;t read that list. Try again.
              </p>
            )}
            {result && result.errors.length > 0 && (
              <ul className="text-error flex flex-col gap-1">
                {result.errors.map(({ line, error }) => (
                  <li key={line}>
                    Line {line}: {error}
                  </li>
                ))}
              </ul>
            )}
            {overLimit.length > 0 && (
              <ul className="border-gold-500 flex flex-col gap-1 rounded-md border p-3">
                {overLimit.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            {result && (
              <p className="bg-muted rounded-md p-3">
                {result.leader && `Leader: ${result.leader.card.name} · `}
                {total} {total === 1 ? "card" : "cards"} from {entries.length}{" "}
                unique
              </p>
            )}
          </div>
          <div className="flex justify-end gap-3">
            <Button size="md" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            {result ? (
              <Button
                size="md"
                variant="gold"
                elevation="flat"
                disabled={entries.length === 0}
                onClick={() => onImport(result.leader?.card ?? null, entries)}
              >
                Import
              </Button>
            ) : (
              <Button
                size="md"
                variant="gold"
                elevation="flat"
                disabled={!text.trim() || isReading}
                onClick={() => void read()}
              >
                {isReading ? "Parsing…" : "Parse"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
