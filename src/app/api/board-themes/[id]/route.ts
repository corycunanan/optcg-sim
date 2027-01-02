/**
 * PATCH  /api/board-themes/[id] — Rename a saved theme or change its settings
 * DELETE /api/board-themes/[id] — Delete it; the default theme takes over if
 * it was the active one
 */

import { NextRequest } from "next/server";
import {
  requireAuth,
  apiSuccess,
  apiAction,
  apiError,
} from "@/lib/api-response";
import { UpdateThemeSchema } from "@/lib/board-theme/api";
import {
  SAVED_THEME_SELECT,
  lockUser,
  toSavedTheme,
} from "@/lib/board-theme/server";
import { prisma } from "@/lib/db";
import { apiLimiter } from "@/lib/rate-limit";
import { parseBody, isErrorResponse } from "@/lib/validators/helpers";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`board-theme-update:${userId}`);
  if (limited) return apiError("Too many requests. Try again later.", 429);

  const { id } = await params;

  try {
    const parsed = await parseBody(request, UpdateThemeSchema);
    if (isErrorResponse(parsed)) return parsed;

    const { count } = await prisma.boardTheme.updateMany({
      where: { id, userId },
      data: parsed,
    });
    if (count === 0) return apiError("Theme not found", 404);

    const theme = await prisma.boardTheme.findFirst({
      where: { id, userId },
      select: SAVED_THEME_SELECT,
    });
    if (!theme) return apiError("Theme not found", 404);

    return apiSuccess(toSavedTheme(theme));
  } catch (error) {
    console.error("[board-themes:update] failed", error);
    return apiError("Failed to save theme", 500);
  }
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`board-theme-delete:${userId}`);
  if (limited) return apiError("Too many requests. Try again later.", 429);

  const { id } = await params;

  try {
    const deleted = await prisma.$transaction(async (tx) => {
      // The same lock as activation, so neither can overtake the other.
      await lockUser(tx, userId);
      const result = await tx.boardTheme.deleteMany({ where: { id, userId } });
      await tx.user.updateMany({
        where: { id: userId, boardThemeId: id },
        data: { boardThemeId: null },
      });
      return result;
    });
    if (deleted.count === 0) return apiError("Theme not found", 404);

    return apiAction();
  } catch (error) {
    console.error("[board-themes:delete] failed", error);
    return apiError("Failed to delete theme", 500);
  }
}
