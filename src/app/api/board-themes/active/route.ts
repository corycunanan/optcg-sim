/**
 * PUT /api/board-themes/active — Choose the theme the player's board uses:
 * a starter theme, one of their saved themes, or null for the default.
 */

import { NextRequest } from "next/server";
import { requireAuth, apiSuccess, apiError } from "@/lib/api-response";
import { SetActiveThemeSchema } from "@/lib/board-theme/api";
import { starterTheme } from "@/lib/board-theme/starters";
import { prisma } from "@/lib/db";
import { apiLimiter } from "@/lib/rate-limit";
import { parseBody, isErrorResponse } from "@/lib/validators/helpers";

export async function PUT(request: NextRequest) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`board-theme-active:${userId}`);
  if (limited) return apiError("Too many requests. Try again later.", 429);

  try {
    const parsed = await parseBody(request, SetActiveThemeSchema);
    if (isErrorResponse(parsed)) return parsed;
    const { themeId } = parsed;

    if (themeId !== null && !starterTheme(themeId)) {
      const own = await prisma.boardTheme.findFirst({
        where: { id: themeId, userId },
        select: { id: true },
      });
      if (!own) return apiError("Theme not found", 404);
    }

    await prisma.user.update({
      where: { id: userId },
      data: { boardThemeId: themeId },
      select: { id: true },
    });

    return apiSuccess({ themeId });
  } catch (error) {
    console.error("[board-themes:set-active] failed", error);
    return apiError("Failed to switch theme", 500);
  }
}
