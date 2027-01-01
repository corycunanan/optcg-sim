import { redirect } from "next/navigation";
import { auth } from "@/auth";
import DecksPage from "../page";

export const metadata = {
  title: "New Deck — OPTCG Simulator",
  description: "Build and validate OPTCG-legal decks",
};

/**
 * A typed or reloaded builder address: Your Decks, with the builder over it.
 * `DeckBuilderHost` in the root layout shows the dialog.
 */
export default async function NewDeckPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
      if (typeof value === "string") query.set(key, value);
    }
    const address = query.size > 0 ? `/decks/new?${query}` : "/decks/new";
    redirect(`/login?callbackUrl=${encodeURIComponent(address)}`);
  }
  return <DecksPage />;
}
