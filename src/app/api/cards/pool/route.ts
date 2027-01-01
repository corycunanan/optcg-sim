/**
 * GET /api/cards/pool?leader=ID — Search the cards a Leader can use
 *
 * With `showBanned=1` banned cards are in it too.
 *
 * The deck builder's search. Unlike GET /api/cards it leaves out what the deck
 * can't hold, and returns what adding a card needs: art and deck rules.
 */

import { NextRequest } from "next/server";
import { apiError, apiList } from "@/lib/api-response";
import { asksForBanned } from "@/lib/cards/banned-cards";
import { prisma } from "@/lib/db";
import { searchCardPool } from "@/lib/decks/card-pool";
import { searchLimiter } from "@/lib/rate-limit";
import { CardPoolParamsSchema } from "@/lib/validators/decks";

export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  const { limited } = await searchLimiter.check(`card-search:${ip}`);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  const parsed = CardPoolParamsSchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries())
  );
  if (!parsed.success) {
    return apiError("Invalid search parameters", 400);
  }

  try {
    const { leader, ...params } = parsed.data;
    const pool = await searchCardPool(prisma, leader, params, {
      showBanned: asksForBanned(request.nextUrl.searchParams),
    });
    if (!pool) return apiError("Leader not found", 404);
    return apiList(pool.cards, pool.pagination);
  } catch (error) {
    console.error("[cards:pool] failed", error);
    return apiError("Failed to search cards", 500);
  }
}
