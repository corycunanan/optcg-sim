/**
 * GET    /api/board-themes/images/[id] — The picture, for its owner only
 * DELETE /api/board-themes/images/[id] — Remove it; themes that used it show
 * their playmat colour instead
 */

import { NextRequest, NextResponse } from "next/server";
import { requireAuth, apiAction, apiError } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import { apiLimiter } from "@/lib/rate-limit";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { id } = await params;

  try {
    const image = await prisma.boardThemeImage.findFirst({
      where: { id, userId },
      select: { data: true, contentType: true },
    });
    if (!image) return apiError("Picture not found", 404);

    return new NextResponse(new Uint8Array(image.data), {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[board-themes:image] failed", error);
    return apiError("Failed to load picture", 500);
  }
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`board-theme-image:${userId}`);
  if (limited) return apiError("Too many requests. Try again later.", 429);

  const { id } = await params;

  try {
    const { count } = await prisma.boardThemeImage.deleteMany({
      where: { id, userId },
    });
    if (count === 0) return apiError("Picture not found", 404);

    return apiAction();
  } catch (error) {
    console.error("[board-themes:delete-image] failed", error);
    return apiError("Failed to delete picture", 500);
  }
}
