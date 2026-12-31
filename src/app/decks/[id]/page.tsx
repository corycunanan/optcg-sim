import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { DeckPageView } from "@/components/decks/deck-page-view";
import { DeckRouteFrame } from "@/components/decks/deck-route-frame";
import { getDeckPage } from "@/lib/decks/deck-page";
import { DECK_PREVIEW_COOKIE } from "@/lib/decks/deck-preview";

export const metadata: Metadata = {
  title: "Deck — OPTCG Simulator",
};

export default async function DeckPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const { id } = await params;
  const deck = await getDeckPage(session.user.id, id);
  if (!deck) notFound();

  const preview = (await cookies()).get(DECK_PREVIEW_COOKIE)?.value;
  return (
    <DeckRouteFrame>
      {/* Keyed, so a duplicate opens fresh: front side up, menus closed. */}
      <DeckPageView key={deck.id} deck={deck} initialPreview={preview} />
    </DeckRouteFrame>
  );
}
