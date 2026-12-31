import Link from "next/link";
import { DeckRouteMessage } from "@/components/decks/deck-route-frame";
import { Button } from "@/components/ui";

/** A deck that doesn't exist, or that belongs to someone else. */
export default function DeckNotFound() {
  return (
    <DeckRouteMessage title="Deck not found">
      <Button asChild size="md">
        <Link href="/decks">Your Decks</Link>
      </Button>
    </DeckRouteMessage>
  );
}
