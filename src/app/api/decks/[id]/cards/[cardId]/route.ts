/**
 * POST   /api/decks/[id]/cards/[cardId] — Add one copy of a card
 * DELETE /api/decks/[id]/cards/[cardId] — Remove one copy of a card
 *
 * Both change only that card and leave the rest of the deck as it is.
 */

import { NextRequest } from "next/server";
import { requireAuth, apiSuccess, apiError } from "@/lib/api-response";
import { readShowBanned } from "@/lib/cards/banned-cards";
import {
  addCardCopy,
  removeCardCopy,
  type DeckCardChangeResult,
} from "@/lib/decks/card-copies";
import { deckCardLimiter } from "@/lib/rate-limit";
import { AddDeckCardSchema } from "@/lib/validators/decks";
import { parseBody, isErrorResponse } from "@/lib/validators/helpers";

type RouteContext = { params: Promise<{ id: string; cardId: string }> };

function toResponse(result: DeckCardChangeResult) {
  if (result.ok) return apiSuccess(result.change);
  return apiError(
    result.message,
    result.status,
    result.status === 422 ? { code: result.reason } : undefined
  );
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await deckCardLimiter.check(userId);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  const { id, cardId } = await params;

  try {
    const parsed = await parseBody(request, AddDeckCardSchema);
    if (isErrorResponse(parsed)) return parsed;

    return toResponse(
      await addCardCopy(userId, id, cardId, parsed.selectedArtUrl ?? null, {
        allowBanned: readShowBanned(request.cookies),
      })
    );
  } catch (error) {
    console.error("[decks:card-add] failed", error);
    return apiError("Failed to add card to deck", 500);
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await deckCardLimiter.check(userId);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  const { id, cardId } = await params;

  try {
    return toResponse(await removeCardCopy(userId, id, cardId));
  } catch (error) {
    console.error("[decks:card-remove] failed", error);
    return apiError("Failed to remove card from deck", 500);
  }
}
