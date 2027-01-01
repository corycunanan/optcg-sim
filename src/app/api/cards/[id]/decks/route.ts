/**
 * GET /api/cards/[id]/decks — Your decks that can take this card
 */

import { NextRequest } from "next/server";
import { requireAuth, apiList, apiError } from "@/lib/api-response";
import { readShowBanned } from "@/lib/cards/banned-cards";
import { listDecksForCard } from "@/lib/decks/card-copies";
import { searchLimiter } from "@/lib/rate-limit";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await searchLimiter.check(`deck-lookup:${userId}`);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  const { id } = await params;

  try {
    const decks = await listDecksForCard(userId, id, {
      allowBanned: readShowBanned(request.cookies),
    });
    return decks ? apiList(decks) : apiError("Card not found", 404);
  } catch (error) {
    console.error("[cards:decks] failed", error);
    return apiError("Failed to look up decks", 500);
  }
}
