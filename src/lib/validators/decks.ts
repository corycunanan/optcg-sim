import { z } from "zod";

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
      previewCards: z.array(
        z.object({
          cardId: z.string(),
          name: z.string(),
          imageUrl: z.string(),
          quantity: z.number(),
        })
      ),
      isLegal: z.boolean(),
      problems: z.array(
        z.object({
          id: z.string(),
          rule: z.string(),
          message: z.string(),
          /** The cards at fault. A Leader in a banned pair has quantity 0. */
          cards: z.array(
            z.object({
              cardId: z.string(),
              name: z.string(),
              quantity: z.number(),
            })
          ),
        })
      ),
      createdAt: z.string(),
      updatedAt: z.string(),
    })
  ),
});
