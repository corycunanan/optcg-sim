import type { Metadata } from "next";
import { headers } from "next/headers";
import { CardsPage } from "@/components/cards/cards-page/cards-page";
import { CardBrowseRateLimitFallback } from "@/app/cards/rate-limit-fallback";
import { getCardsPageData } from "@/lib/cards/cards-page-data";
import { checkPublicCardBrowseRateLimit } from "@/lib/cards/public-rate-limit";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cards — OPTCG Simulator",
  description:
    "Search every One Piece Trading Card Game card by set, color, type, trait and effect.",
};

export default async function CardsRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { limited } = await checkPublicCardBrowseRateLimit(await headers());
  if (limited) return <CardBrowseRateLimitFallback />;

  return <CardsPage {...await getCardsPageData(await searchParams)} />;
}
