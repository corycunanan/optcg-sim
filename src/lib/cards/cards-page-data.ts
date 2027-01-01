import { prisma } from "@/lib/db";
import { CARD_SEARCH_SELECT } from "@/lib/cards/card-select";
import { CARDS_PAGE_SIZE, type CardResults } from "@/lib/cards/card-results";
import {
  parseCardsQuery,
  toParamsReader,
  toSections,
} from "@/lib/cards/cards-query";
import { getLatestBoosterSet } from "@/lib/cards/latest-set";
import { buildCardOrderBy, resolveCardWhereClause } from "@/lib/cards/search";
import type { SetOption } from "@/lib/cards/set-options";

export interface CardsPageData {
  latestSet: string;
  /** The "Show banned cards" setting as the server read it. */
  showBanned: boolean;
  sets: SetOption[];
  /** The first cards of the address by search. One that couldn't be read is
   *  missing: the page then asks for it itself, and can say so and try again. */
  initial: Record<string, CardResults>;
}

async function loadSets(): Promise<SetOption[]> {
  try {
    return await prisma.cardSet.findMany({
      distinct: ["setLabel"],
      select: { setLabel: true, setName: true },
      orderBy: { packId: "asc" },
    });
  } catch (error) {
    console.error("[cards:page] sets failed", error);
    return [];
  }
}

async function loadFirstCards(search: string): Promise<CardResults | null> {
  try {
    const params = Object.fromEntries(new URLSearchParams(search));
    const where = await resolveCardWhereClause(prisma, params);
    const [cards, total] = await Promise.all([
      prisma.card.findMany({
        where,
        orderBy: buildCardOrderBy(params.sort),
        take: CARDS_PAGE_SIZE,
        select: CARD_SEARCH_SELECT,
      }),
      prisma.card.count({ where }),
    ]);
    return { cards, total };
  } catch (error) {
    console.error("[cards:page] cards failed", error);
    return null;
  }
}

export async function getCardsPageData(
  searchParams: Record<string, string | string[] | undefined>,
  showBanned: boolean
): Promise<CardsPageData> {
  const latestSet = await getLatestBoosterSet();
  const query = parseCardsQuery(toParamsReader(searchParams));
  // By type starts with two sections: a set's Leaders don't fill the screen.
  const searches = toSections(query, latestSet, showBanned)
    .slice(0, 2)
    .map(({ search }) => search);
  const [sets, ...results] = await Promise.all([
    loadSets(),
    ...searches.map(loadFirstCards),
  ]);
  const initial: CardsPageData["initial"] = {};
  searches.forEach((search, i) => {
    const found = results[i];
    if (found) initial[search] = found;
  });
  return { latestSet, showBanned, sets, initial };
}
