/**
 * POST /api/decks/[id]/duplicate — Copy a deck into a new one you own
 */

import { NextRequest } from "next/server";
import { requireAuth, apiSuccess, apiError } from "@/lib/api-response";
import { duplicateDeck } from "@/lib/decks/duplicate";
import { apiLimiter } from "@/lib/rate-limit";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`deck-create:${userId}`);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  const { id } = await params;

  try {
    const deck = await duplicateDeck(userId, id);
    return deck ? apiSuccess(deck, 201) : apiError("Deck not found", 404);
  } catch (error) {
    console.error("[decks:duplicate] failed", error);
    return apiError("Failed to duplicate deck", 500);
  }
}
