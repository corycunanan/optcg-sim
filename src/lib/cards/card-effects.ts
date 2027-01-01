/** Searching and counting by the effects in `card-effect-list.ts`. */

import { Prisma } from "@prisma/client";
import { CARD_EFFECTS, type CardEffectDefinition } from "./card-effect-list";

const EFFECTS_BY_ID = new Map<string, CardEffectDefinition>(
  CARD_EFFECTS.map((effect) => [effect.id, effect])
);

/** No printed effect text and no Trigger text. */
const NO_EFFECT_WHERE = {
  effectText: "",
  OR: [{ triggerText: null }, { triggerText: "" }],
} satisfies Prisma.CardWhereInput;

/** Same rule as `NO_EFFECT_WHERE`, for the counts query. */
const NO_EFFECT_SQL = Prisma.sql`("effectText" = '' AND COALESCE("triggerText", '') = '')`;

/**
 * Clause matching cards with any of the listed effects. Unknown ids are
 * ignored; `null` means nothing usable was asked for.
 */
export function buildCardEffectsWhere(
  ids: readonly string[]
): Prisma.CardWhereInput | null {
  const effects = ids.flatMap((id) => EFFECTS_BY_ID.get(id) ?? []);
  const tags = [...new Set(effects.flatMap((effect) => effect.tags ?? []))];
  const clauses: Prisma.CardWhereInput[] = [];

  if (tags.length > 0) clauses.push({ effectTags: { hasSome: tags } });
  if (effects.some((effect) => effect.tags === null)) {
    clauses.push(NO_EFFECT_WHERE);
  }

  if (clauses.length === 0) return null;
  return clauses.length === 1 ? clauses[0] : { OR: clauses };
}

/** SQL predicate for one effect, matching what picking only it returns. */
export function cardEffectSql(effect: CardEffectDefinition): Prisma.Sql {
  return effect.tags === null
    ? NO_EFFECT_SQL
    : Prisma.sql`"effectTags" && ARRAY[${Prisma.join([...effect.tags])}]::text[]`;
}
