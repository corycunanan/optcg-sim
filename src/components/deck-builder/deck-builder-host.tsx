"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import {
  moveDeckBuilder,
  parseBuilderAddress,
} from "@/lib/deck-builder/builder-address";

const DeckBuilderDialog = dynamic(
  () => import("./deck-builder-dialog").then((m) => m.DeckBuilderDialog),
  { ssr: false }
);

/**
 * Shows the deck builder while the address is one of its own, over whatever
 * page is behind it. `openDeckBuilder` changes the address without leaving the
 * page; a typed or reloaded address renders that route's page first.
 */
export function DeckBuilderHost() {
  const target = parseBuilderAddress(usePathname());
  const router = useRouter();
  /** The new deck this dialog saved: same dialog, now at another address. */
  const [createdId, setCreatedId] = useState<string | null>(null);
  const hasSaved = useRef(false);
  const isOpen = target !== undefined;

  if (!isOpen && createdId !== null) setCreatedId(null);

  useEffect(() => {
    if (isOpen || !hasSaved.current) return;
    hasSaved.current = false;
    // The page behind was drawn before the deck changed.
    router.refresh();
  }, [isOpen, router]);

  if (!target) return null;
  const isCreated = target.deckId !== null && target.deckId === createdId;

  return (
    <DeckBuilderDialog
      key={isCreated ? "new" : (target.deckId ?? "new")}
      deckId={isCreated ? null : target.deckId}
      onSaved={(deckId) => {
        hasSaved.current = true;
        if (target.deckId !== null) return;
        setCreatedId(deckId);
        moveDeckBuilder(deckId);
      }}
    />
  );
}
