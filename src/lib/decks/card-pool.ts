import { BanStatus, type Prisma, type PrismaClient } from "@prisma/client";
import {
  buildCardOrderBy,
  buildCardPagination,
  resolveCardWhereClause,
  type CardSearchParams,
} from "@/lib/cards/search";
import { orderSets } from "@/lib/cards/set-options";
import { createLeaderFit, keepDeckRules } from "@/lib/deck-builder/leader-fit";
import { collectDeckRestrictionRules } from "@/lib/deck-builder/validation";
import { CARD_SELECT } from "@/lib/decks/card-select";

const POOL_SELECT = {
  ...CARD_SELECT,
  artVariants: {
    select: { id: true, label: true, imageUrl: true },
    orderBy: { variantId: "asc" },
  },
} as const satisfies Prisma.CardSelect;

type PoolRow = Prisma.CardGetPayload<{ select: typeof POOL_SELECT }>;

function toPoolCard(row: PoolRow) {
  return { ...row, effectSchema: keepDeckRules(row.effectSchema) };
}

/** Which cards a deck may be offered: banned ones only when asked for. */
function banFilter(showBanned: boolean): Prisma.CardWhereInput {
  return showBanned ? {} : { banStatus: { not: BanStatus.BANNED } };
}

/** Every Leader a deck can have, newest set first. */
export async function listLeaders(
  prisma: Pick<PrismaClient, "card">,
  { showBanned = false }: { showBanned?: boolean } = {}
) {
  const rows = await prisma.card.findMany({
    where: { type: "Leader", ...banFilter(showBanned) },
    orderBy: { id: "asc" },
    select: POOL_SELECT,
  });
  const sets = [...new Set(rows.map((row) => row.originSet))].map(
    (setLabel) => ({ setLabel, setName: "" })
  );
  const rank = new Map(
    orderSets(sets).map(({ setLabel }, index) => [setLabel, index])
  );
  return rows
    .sort((a, b) => rank.get(a.originSet)! - rank.get(b.originSet)!)
    .map(toPoolCard);
}

const MAIN_DECK_TYPES = ["Character", "Event", "Stage"];

/** The picked values that are possible, or everything possible if none is. */
function narrow(picked: string | undefined, possible: string[]): string {
  const kept = (picked ?? "").split(",").filter((v) => possible.includes(v));
  return (kept.length > 0 ? kept : possible).join(",");
}

/**
 * One page of the cards a Leader can use, cheapest first. Null when there is
 * no such Leader.
 */
export async function searchCardPool(
  prisma: Pick<PrismaClient, "card" | "$queryRaw">,
  leaderId: string,
  params: Pick<
    CardSearchParams,
    "q" | "set" | "type" | "color" | "cost" | "page" | "limit"
  >,
  { showBanned = false }: { showBanned?: boolean } = {}
) {
  const leader = await prisma.card.findUnique({
    where: { id: leaderId },
    select: { type: true, color: true, effectSchema: true },
  });
  if (leader?.type !== "Leader") return null;

  const matches = await resolveCardWhereClause(prisma, {
    ...params,
    type: narrow(params.type, MAIN_DECK_TYPES),
    color: narrow(params.color, leader.color),
  });
  const where: Prisma.CardWhereInput = {
    AND: [matches, banFilter(showBanned)],
  };

  // A Leader's own deck rules are effect data, which SQL can't judge. Only a
  // few Leaders have any, so only their searches pay for this extra read.
  if (collectDeckRestrictionRules(leader).length > 0) {
    const fits = createLeaderFit(leader);
    const candidates = await prisma.card.findMany({
      where,
      select: CARD_SELECT,
    });
    where.id = { in: candidates.filter(fits).map((card) => card.id) };
  }

  const { page, limit, skip } = buildCardPagination(params.page, params.limit);
  const [rows, total] = await Promise.all([
    prisma.card.findMany({
      where,
      orderBy: buildCardOrderBy("cost:asc"),
      skip,
      take: limit,
      select: POOL_SELECT,
    }),
    prisma.card.count({ where }),
  ]);

  return {
    cards: rows.map(toPoolCard),
    pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
  };
}
