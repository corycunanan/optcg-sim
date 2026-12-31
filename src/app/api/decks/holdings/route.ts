/**
 * GET /api/decks/holdings?cardIds=A,B — Which of your decks hold each card
 */

import { NextRequest } from "next/server";
import { requireAuth, apiList, apiError } from "@/lib/api-response";
import { listDeckHoldings } from "@/lib/decks/card-copies";
import { searchLimiter } from "@/lib/rate-limit";
import { DeckHoldingsQuerySchema } from "@/lib/validators/decks";

export async function GET(request: NextRequest) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await searchLimiter.check(`deck-lookup:${userId}`);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  const parsed = DeckHoldingsQuerySchema.safeParse({
    cardIds: request.nextUrl.searchParams.get("cardIds") ?? "",
  });
  if (!parsed.success) {
    return apiError("cardIds must list 1 to 100 cards", 400);
  }

  try {
    return apiList(await listDeckHoldings(userId, parsed.data.cardIds));
  } catch (error) {
    console.error("[decks:holdings] failed", error);
    return apiError("Failed to look up decks", 500);
  }
}
