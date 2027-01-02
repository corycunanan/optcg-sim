import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ThemesView } from "@/components/board-theme/themes-view";
import { DeckRouteFrame } from "@/components/decks/deck-route-frame";

export const metadata = {
  title: "Board Themes — OPTCG Simulator",
};

export default async function ThemesPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const { edit } = await searchParams;

  return (
    <DeckRouteFrame>
      <ThemesView editId={edit} />
    </DeckRouteFrame>
  );
}
