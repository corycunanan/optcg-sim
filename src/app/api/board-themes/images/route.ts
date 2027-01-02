/**
 * POST /api/board-themes/images — Upload a playmat picture. The body is the
 * image itself, already resized by the browser.
 */

import { NextRequest } from "next/server";
import { requireAuth, apiSuccess, apiError } from "@/lib/api-response";
import {
  MAX_THEME_IMAGES,
  MAX_THEME_IMAGE_BYTES,
} from "@/lib/board-theme/api";
import { sniffImageType } from "@/lib/board-theme/image-type";
import { lockUser } from "@/lib/board-theme/server";
import { prisma } from "@/lib/db";
import { apiLimiter } from "@/lib/rate-limit";

const TOO_LARGE = "That picture is too large";

export async function POST(request: NextRequest) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`board-theme-image:${userId}`);
  if (limited) return apiError("Too many requests. Try again later.", 429);

  if (Number(request.headers.get("content-length")) > MAX_THEME_IMAGE_BYTES) {
    return apiError(TOO_LARGE, 400);
  }

  try {
    const data = new Uint8Array(await request.arrayBuffer());
    if (data.length > MAX_THEME_IMAGE_BYTES) return apiError(TOO_LARGE, 400);

    // The stored type comes from the bytes, never from the request header.
    const contentType = sniffImageType(data);
    if (!contentType) {
      return apiError("Upload a JPEG, PNG or WebP picture", 400);
    }

    const created = await prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const count = await tx.boardThemeImage.count({ where: { userId } });
      if (count >= MAX_THEME_IMAGES) return null;
      return tx.boardThemeImage.create({
        data: { userId, data, contentType },
        select: { id: true },
      });
    });
    if (!created) {
      return apiError(
        `You can keep up to ${MAX_THEME_IMAGES} pictures. Delete one first.`,
        409
      );
    }

    return apiSuccess(created, 201);
  } catch (error) {
    console.error("[board-themes:upload] failed", error);
    return apiError("Failed to upload picture", 500);
  }
}
