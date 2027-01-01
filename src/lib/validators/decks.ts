import { z } from "zod";
import { CardResponseSchema, CardSearchParamsSchema } from "./cards";

const DeckCardSchema = z.object({
  cardId: z.string().min(1),
  quantity: z.number().int().min(1).max(50),
  selectedArtUrl: z.string().nullable().optional(),
});

const TestDeckOrderSchema = z
  .object({
    life: z.array(z.string().min(1)),
    hand: z.array(z.string().min(1)).length(5),
  })
  .nullable()
  .optional();

export const CreateDeckSchema = z.object({
  name: z.string().min(1, "Name is required"),
  leaderId: z.string().min(1, "leaderId is required"),
  leaderArtUrl: z.string().nullable().optional(),
  sleeveUrl: z.string().nullable().optional(),
  donArtUrl: z.string().nullable().optional(),
  donBackUrl: z.string().nullable().optional(),
  testOrder: TestDeckOrderSchema,
  format: z.string().optional(),
  cards: z.array(DeckCardSchema).optional(),
});

export const UpdateDeckSchema = z.object({
  name: z.string().min(1).optional(),
  leaderId: z.string().min(1).optional(),
  leaderArtUrl: z.string().nullable().optional(),
  sleeveUrl: z.string().nullable().optional(),
  donArtUrl: z.string().nullable().optional(),
  donBackUrl: z.string().nullable().optional(),
  testOrder: TestDeckOrderSchema,
  format: z.string().optional(),
  cards: z.array(DeckCardSchema).optional(),
  /** The deck's `updatedAt` when it was opened. If it changed since, the update
   *  is refused with 409. Left out, the update always goes through. */
  baseUpdatedAt: z.iso.datetime().optional(),
});

export const ImportDeckSchema = z.object({
  text: z.string().min(1, "Text field is required"),
});

/** POST /api/decks/[id]/cards/[cardId] — the art showing when it was added. */
export const AddDeckCardSchema = z.object({
  selectedArtUrl: z.string().nullable().optional(),
});

/** GET /api/decks/holdings — one page of cards at a time. */
export const DeckHoldingsQuerySchema = z.object({
  cardIds: z
    .string()
    .transform((value) => [
      ...new Set(
        value
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean)
      ),
    ])
    .pipe(z.array(z.string()).min(1).max(100)),
});

/** Response to adding or removing one copy. */
export const DeckCardChangeResponseSchema = z.object({
  data: z.object({
    deckId: z.string(),
    cardId: z.string(),
    copies: z.number(),
    selectedArtUrl: z.string().nullable(),
    totalCards: z.number(),
    updatedAt: z.string(),
  }),
});

/** GET /api/cards/[id]/decks — your decks that can take a card. */
export const DecksForCardResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      leader: z.object({
        id: z.string(),
        name: z.string(),
        imageUrl: z.string(),
      }),
      colors: z.array(z.string()),
      totalCards: z.number(),
      copies: z.number(),
      /** The copy limit for this card in this deck. */
      maxCopies: z.number(),
      canAdd: z.boolean(),
      /** Why another copy can't be added; null when it can. */
      blockedMessage: z.string().nullable(),
      updatedAt: z.string(),
    })
  ),
});

/** GET /api/decks/holdings — cards you hold, each with its decks. */
export const DeckHoldingsResponseSchema = z.object({
  data: z.array(
    z.object({
      cardId: z.string(),
      decks: z.array(
        z.object({ id: z.string(), name: z.string(), copies: z.number() })
      ),
    })
  ),
});

/** The fields GET /api/decks adds for deck tiles. */
export const DeckSummaryListResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      leaderId: z.string(),
      leaderName: z.string().nullable(),
      leaderImageUrl: z.string().nullable(),
      format: z.string(),
      totalCards: z.number(),
      colors: z.array(z.string()),
      leaderColors: z.array(z.string()),
      previewCards: z.array(
        z.object({
          cardId: z.string(),
          name: z.string(),
          imageUrl: z.string(),
          quantity: z.number(),
        })
      ),
      isLegal: z.boolean(),
      /** Broken rules worded for `DeckStatusBadge`; empty when legal. */
      problems: z.array(
        z.object({
          id: z.string(),
          parts: z.array(
            z.object({ text: z.string(), cardId: z.string().optional() })
          ),
        })
      ),
      createdAt: z.string(),
      updatedAt: z.string(),
    })
  ),
});

/** GET /api/cards/pool — the cards a Leader can use. */
export const CardPoolParamsSchema = CardSearchParamsSchema.pick({
  q: true,
  set: true,
  type: true,
  color: true,
  cost: true,
  page: true,
  limit: true,
}).extend({ leader: z.string().min(1) });

/** A card as the deck builder lists it: all a deck needs, and its art. */
export const PoolCardSchema = CardResponseSchema.extend({
  artVariants: z.array(
    z.object({ id: z.string(), label: z.string(), imageUrl: z.string() })
  ),
});

export type PoolCard = z.infer<typeof PoolCardSchema>;

export const CardPoolResponseSchema = z.object({
  data: z.array(PoolCardSchema),
  pagination: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
    totalPages: z.number(),
  }),
});

/** GET /api/cards/leaders response envelope. */
export const LeaderListResponseSchema = z.object({
  data: z.array(PoolCardSchema),
});

/** GET /api/sets response envelope. */
export const SetListResponseSchema = z.object({
  data: z.array(z.object({ setLabel: z.string(), setName: z.string() })),
});
