import { Prisma, type PrismaClient } from "@prisma/client";
import { CARD_EFFECTS } from "@/lib/cards/card-effect-list";
import { cardEffectSql } from "@/lib/cards/card-effects";
import { EFFECT_FACET_GROUPS } from "@shared/effect-facets";

type FacetRow = { value: string };
type FacetCountRow = { value: string; count: number };

/** One filter option with its fixed total across every set. */
export interface FacetCount {
  value: string;
  label: string;
  count: number;
}

/** Stored rarity values in display order; unlisted ones follow, sorted. */
const RARITY_LABELS: readonly (readonly [value: string, label: string])[] = [
  ["Leader", "Leader"],
  ["Common", "Common"],
  ["Uncommon", "Uncommon"],
  ["Rare", "Rare"],
  ["SuperRare", "Super Rare"],
  ["SecretRare", "Secret Rare"],
  ["Special", "Special"],
  ["SpecialCard", "Special Card"],
  ["TreasureRare", "Treasure Rare"],
  ["Promo", "Promo"],
];
const RARITY_ORDER = new Map(
  RARITY_LABELS.map(([value, label], index) => [value, { label, index }])
);

function normalizeFacetRows(rows: FacetRow[]) {
  return [...new Set(rows.map(({ value }) => value))].sort();
}

function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function rarityCounts(rows: FacetCountRow[]): FacetCount[] {
  const position = (value: string) =>
    RARITY_ORDER.get(value)?.index ?? RARITY_LABELS.length;
  return rows
    .map(({ value, count }) => ({
      value,
      label: RARITY_ORDER.get(value)?.label ?? value,
      count,
    }))
    .sort(
      (a, b) =>
        position(a.value) - position(b.value) || compareText(a.value, b.value)
    );
}

export async function getFacetVocabulary(
  prisma: Pick<PrismaClient, "$queryRaw">,
  { showBanned = false }: { showBanned?: boolean } = {}
) {
  // The totals count the cards that search shows.
  const counted = showBanned
    ? Prisma.sql`TRUE`
    : Prisma.sql`"banStatus" <> 'BANNED'`;
  const effectColumns = CARD_EFFECTS.map(
    (effect) =>
      Prisma.sql`(COUNT(*) FILTER (WHERE ${cardEffectSql(effect)}))::int AS ${Prisma.raw(`"${effect.id}"`)}`
  );

  const [traitRows, effectTraitRows, rarityRows, effectRows] =
    await Promise.all([
      // A card counts once per trait even if its array repeats the value.
      prisma.$queryRaw<FacetCountRow[]>`
        SELECT trait AS "value", COUNT(DISTINCT "id")::int AS "count"
        FROM "cards", unnest("traits") AS trait
        WHERE ${counted}
        GROUP BY trait
      `,
      prisma.$queryRaw<FacetRow[]>`
        SELECT DISTINCT unnest("effectTraits") AS "value"
        FROM "cards"
        WHERE ${counted}
      `,
      prisma.$queryRaw<FacetCountRow[]>`
        SELECT "rarity" AS "value", COUNT(*)::int AS "count"
        FROM "cards"
        WHERE ${counted}
        GROUP BY "rarity"
      `,
      prisma.$queryRaw<Record<string, number>[]>`
        SELECT ${Prisma.join(effectColumns)} FROM "cards"
        WHERE ${counted}
      `,
    ]);

  const traits: FacetCount[] = traitRows
    .map(({ value, count }) => ({ value, label: value, count }))
    .sort((a, b) => compareText(a.value, b.value));

  return {
    traits: traits.map(({ value }) => value),
    effectTraits: normalizeFacetRows(effectTraitRows),
    groups: EFFECT_FACET_GROUPS,
    counts: {
      traits,
      effects: CARD_EFFECTS.map(({ id, label }) => ({
        value: id,
        label,
        count: effectRows[0]?.[id] ?? 0,
      })),
      rarities: rarityCounts(rarityRows),
    },
  };
}
