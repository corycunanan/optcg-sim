import { redirect } from "next/navigation";
import { auth } from "@/auth";

/**
 * Temporary address of the new deck builder, until OPT-1161 moves it to
 * /decks/new. The dialog itself comes from `DeckBuilderHost`.
 */
export default async function NewDeckPreviewPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/preview/deck-builder/new");
  }
  return null;
}
