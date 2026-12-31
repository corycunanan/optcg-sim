"use client";

import { DeckRouteError } from "@/components/decks/deck-route-error";

export default function DecksError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <DeckRouteError
      title="Couldn't load your decks."
      boundary="decks"
      {...props}
    />
  );
}
