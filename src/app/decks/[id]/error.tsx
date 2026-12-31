"use client";

import { DeckRouteError } from "@/components/decks/deck-route-error";

export default function DeckError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <DeckRouteError
      title="Couldn't load this deck."
      boundary="deck-page"
      {...props}
    />
  );
}
