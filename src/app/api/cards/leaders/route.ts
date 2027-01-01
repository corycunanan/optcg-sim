/**
 * GET /api/cards/leaders — Every Leader, for the deck builder's Leader pick.
 * Banned ones only with `showBanned=1`.
 */

import { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/lib/api-response";
import { asksForBanned } from "@/lib/cards/banned-cards";
import { prisma } from "@/lib/db";
import { listLeaders } from "@/lib/decks/card-pool";
import { searchLimiter } from "@/lib/rate-limit";

const CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=3600";

export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  const { limited } = await searchLimiter.check(`card-search:${ip}`);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  try {
    const leaders = await listLeaders(prisma, {
      showBanned: asksForBanned(request.nextUrl.searchParams),
    });
    return apiSuccess(leaders, 200, {
      "Cache-Control": CACHE_CONTROL,
    });
  } catch (error) {
    console.error("[cards:leaders] failed", error);
    return apiError("Failed to load Leaders", 500);
  }
}
