import type { Prisma } from "@prisma/client";

/** Public card fields shared by detail and mutation responses. */
export const CARD_PUBLIC_SELECT = {
  id: true,
  originSet: true,
  name: true,
  color: true,
  type: true,
  cost: true,
  power: true,
  counter: true,
  attribute: true,
  life: true,
  traits: true,
  rarity: true,
  effectText: true,
  triggerText: true,
  effectSchema: true,
  effectTags: true,
  effectTraits: true,
  imageUrl: true,
  blockNumber: true,
  banStatus: true,
  isReprint: true,
} as const satisfies Prisma.CardSelect;

/**
 * Card projection for card grids and their tooltips: the Cards page and the
 * deck builder's search.
 */
export const CARD_SEARCH_SELECT = {
  id: true,
  name: true,
  color: true,
  type: true,
  cost: true,
  power: true,
  counter: true,
  life: true,
  traits: true,
  attribute: true,
  effectText: true,
  triggerText: true,
  effectTags: true,
  effectTraits: true,
  imageUrl: true,
  banStatus: true,
  artVariants: {
    orderBy: { variantId: "asc" },
    select: { id: true, label: true, imageUrl: true },
  },
} as const satisfies Prisma.CardSelect;

/** Public card database projection matching the card browser client contract. */
export const CARD_BROWSER_SELECT = {
  id: true,
  originSet: true,
  name: true,
  color: true,
  type: true,
  cost: true,
  power: true,
  counter: true,
  attribute: true,
  traits: true,
  rarity: true,
  effectText: true,
  triggerText: true,
  imageUrl: true,
  blockNumber: true,
  banStatus: true,
  isReprint: true,
  _count: { select: { artVariants: true } },
  cardSets: {
    where: { isOrigin: true },
    take: 1,
    select: { setLabel: true },
  },
} as const satisfies Prisma.CardSelect;
