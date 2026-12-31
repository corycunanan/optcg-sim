import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { DeckRouteFrame } from "@/components/decks/deck-route-frame";
import {
  DeckTile,
  DeckTileGrid,
  NewDeckTile,
} from "@/components/decks/deck-tile";
import { NumberBadge } from "@/components/ui";
import { listDeckSummaries } from "@/lib/decks/summaries";

export const metadata = {
  title: "Your Decks — OPTCG Simulator",
};

export default async function DecksPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const decks = await listDeckSummaries(session.user.id);

  return (
    <DeckRouteFrame>
      <div className="flex flex-col gap-6 px-4 py-8 @min-[40rem]/page:px-16">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-4">
            <h1 className="font-display text-content-primary text-3xl">
              Your Decks
            </h1>
            <NumberBadge
              value={decks.length}
              label={decks.length === 1 ? "deck" : "decks"}
            />
          </div>
          {decks.length === 0 && (
            <p className="text-content-secondary text-base">
              You have no decks yet.
            </p>
          )}
        </div>
        <DeckTileGrid>
          <li>
            <NewDeckTile />
          </li>
          {decks.map((deck) => (
            <li key={deck.id} className="min-w-0">
              <DeckTile deck={deck} />
            </li>
          ))}
        </DeckTileGrid>
      </div>
    </DeckRouteFrame>
  );
}
