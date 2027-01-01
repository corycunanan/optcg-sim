/**
 * GET /api/cards/leaders — Every Leader, for the deck builder's Leader pick
 */

import { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/lib/api-response";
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
    return apiSuccess(await listLeaders(prisma), 200, {
      "Cache-Control": CACHE_CONTROL,
    });
  } catch (error) {
    console.error("[cards:leaders] failed", error);
    return apiError("Failed to load Leaders", 500);
  }
}
