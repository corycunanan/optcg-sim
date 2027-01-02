/**
 * GET  /api/board-themes — The player's saved themes, uploads and active theme
 * POST /api/board-themes — Save a new theme
 */

import { NextRequest } from "next/server";
import { requireAuth, apiSuccess, apiError } from "@/lib/api-response";
import { CreateThemeSchema, MAX_SAVED_THEMES } from "@/lib/board-theme/api";
import {
  SAVED_THEME_SELECT,
  lockUser,
  toSavedTheme,
} from "@/lib/board-theme/server";
import { prisma } from "@/lib/db";
import { apiLimiter } from "@/lib/rate-limit";
import { parseBody, isErrorResponse } from "@/lib/validators/helpers";

export async function GET() {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  try {
    const [user, themes, images] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { boardThemeId: true },
      }),
      prisma.boardTheme.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: SAVED_THEME_SELECT,
      }),
      prisma.boardThemeImage.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      }),
    ]);

    return apiSuccess({
      activeThemeId: user?.boardThemeId ?? null,
      themes: themes.map(toSavedTheme).filter((theme) => theme !== null),
      imageIds: images.map((image) => image.id),
    });
  } catch (error) {
    console.error("[board-themes:list] failed", error);
    return apiError("Failed to load themes", 500);
  }
}

export async function POST(request: NextRequest) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`board-theme-create:${userId}`);
  if (limited) return apiError("Too many requests. Try again later.", 429);

  try {
    const parsed = await parseBody(request, CreateThemeSchema);
    if (isErrorResponse(parsed)) return parsed;

    const created = await prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const count = await tx.boardTheme.count({ where: { userId } });
      if (count >= MAX_SAVED_THEMES) return null;
      return tx.boardTheme.create({
        data: { userId, name: parsed.name, config: parsed.config },
        select: SAVED_THEME_SELECT,
      });
    });
    if (!created) {
      return apiError(
        `You can save up to ${MAX_SAVED_THEMES} themes. Delete one first.`,
        409
      );
    }

    return apiSuccess(toSavedTheme(created), 201);
  } catch (error) {
    console.error("[board-themes:create] failed", error);
    return apiError("Failed to save theme", 500);
  }
}
