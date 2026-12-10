/**
 * PUT /api/user/animation-speed — Save the player's game animation speed
 * (OPT-1126). The value is client-only presentation: the game server never
 * reads it. The session picks it up on its next refresh, so it follows the
 * player to other devices.
 */

import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { requireAuth, apiSuccess, apiError } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import { apiLimiter } from "@/lib/rate-limit";
import { resolveAnimationSpeed } from "@/lib/animation-speed";
import { SetAnimationSpeedSchema } from "@/lib/validators/user";
import { parseBody, isErrorResponse } from "@/lib/validators/helpers";

export async function PUT(request: NextRequest) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;

  const { limited } = await apiLimiter.check(
    `animation-speed:${authResult.userId}`
  );
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  try {
    const parsed = await parseBody(request, SetAnimationSpeedSchema);
    if (isErrorResponse(parsed)) return parsed;

    const user = await prisma.user.update({
      where: { id: authResult.userId },
      data: { animationSpeed: parsed.animationSpeed },
      select: { animationSpeed: true },
    });

    return apiSuccess({
      animationSpeed: resolveAnimationSpeed(user.animationSpeed),
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return apiError("User not found", 404);
    }
    console.error("[user:set-animation-speed] failed", error);
    return apiError("Failed to save animation speed", 500);
  }
}
