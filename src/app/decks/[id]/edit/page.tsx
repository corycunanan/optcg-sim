import { redirect } from "next/navigation";
import { auth } from "@/auth";
import DeckPage from "../page";

export const metadata = {
  title: "Edit Deck — OPTCG Simulator",
};

/** The deck page, with the builder over it; see ../../new/page.tsx. */
export default async function EditDeckPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    const address = `/decks/${encodeURIComponent((await params).id)}/edit`;
    redirect(`/login?callbackUrl=${encodeURIComponent(address)}`);
  }
  return <DeckPage params={params} />;
}
