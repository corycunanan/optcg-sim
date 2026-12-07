/**
 * GET /api/game/[id]  — Read game session status for a participant
 * POST /api/game/[id] — Resolve a stuck game when websocket recovery fails
 */

import { after, NextRequest } from "next/server";
import { requireAuth, apiSuccess, apiError } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import { finalizeGameResult, notifyRestoredLobby } from "@/lib/game/finalize";
import { buildNotifyEndPayload } from "@/lib/game/notify-end";
import {
  gameWorkerFetch,
  isGameWorkerConfigured,
} from "@/lib/game-worker/client";
import { notifyGame } from "@/lib/realtime/fanout-game";
import { GameActionSchema } from "@/lib/validators/game";
import type { GameEndReasonCode } from "@/lib/validators/game";
import { parseBody, isErrorResponse } from "@/lib/validators/helpers";
import { apiLimiter } from "@/lib/rate-limit";

type WinnerPerspective = "SELF" | "OPPONENT" | "NONE";

function getWinnerPerspective(
  winnerId: string | null,
  userId: string
): WinnerPerspective {
  if (!winnerId) return "NONE";
  return winnerId === userId ? "SELF" : "OPPONENT";
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { id } = await params;

  const game = await prisma.gameSession.findFirst({
    // Deliberately omit a status filter. An admitted spectator may keep viewing
    // the same board after FINISHED/ABANDONED; OPT-565 owns terminal-game UX.
    where: {
      id,
      OR: [
        { player1Id: userId },
        { player2Id: userId },
        {
          AND: [
            { player1Id: { not: userId } },
            { player2Id: { not: userId } },
            {
              lobby: {
                allowSpectators: true,
                spectators: { some: { userId } },
              },
            },
          ],
        },
      ],
    },
    select: {
      id: true,
      mode: true,
      status: true,
      winnerId: true,
      winReason: true,
      player1Id: true,
      player2Id: true,
      startedAt: true,
    },
  });

  if (!game) {
    return apiError("Game not found", 404);
  }

  const playerIndex =
    game.player1Id === userId ? 0 : game.player2Id === userId ? 1 : undefined;
  const isPlayer = playerIndex !== undefined;

  return apiSuccess(
    {
      id: game.id,
      mode: game.mode,
      status: game.status,
      winnerId: game.winnerId,
      winReason: game.winReason,
      winnerPerspective: isPlayer
        ? getWinnerPerspective(game.winnerId, userId)
        : "NONE",
      canFallbackConcede: isPlayer && game.status === "IN_PROGRESS",
      // OPT-1072: the in-game chat shows messages sent since this time.
      startedAt: game.startedAt.toISOString(),
      ...(playerIndex !== undefined ? { playerIndex } : {}),
    },
    200,
    { "Cache-Control": "no-store" }
  );
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`game-action:${userId}`);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  const { id } = await params;

  const parsed = await parseBody(request, GameActionSchema);
  if (isErrorResponse(parsed)) return parsed;

  if (parsed.action === "FINALIZE") {
    return handleFinalize(id, userId, parsed);
  }

  return handleConcede(id, userId);
}

async function handleFinalize(
  gameId: string,
  userId: string,
  body: {
    winnerId?: string | null;
    winReason?: string | null;
    reasonCode?: GameEndReasonCode | null;
  }
) {
  const game = await prisma.gameSession.findFirst({
    where: {
      id: gameId,
      OR: [{ player1Id: userId }, { player2Id: userId }],
    },
    select: { id: true, status: true, player1Id: true, player2Id: true },
  });

  if (!game) {
    return apiError("Game not found", 404);
  }

  if (game.status !== "IN_PROGRESS") {
    return apiSuccess({ id: game.id, status: game.status, finalized: false });
  }

  const { winnerId, winReason } = body;
  if (
    winnerId != null &&
    winnerId !== game.player1Id &&
    winnerId !== game.player2Id
  ) {
    return apiError("Invalid winnerId", 400);
  }

  const finalization = await finalizeGameResult({
    gameId: game.id,
    status: "FINISHED",
    winnerId: winnerId ?? null,
    winReason: winReason ?? "Game ended",
    reasonCode: body.reasonCode ?? null,
  });

  if (finalization.alreadyFinal) {
    const current = await prisma.gameSession.findUnique({
      where: { id: game.id },
      select: { id: true, status: true },
    });
    return apiSuccess({
      id: game.id,
      status: current?.status ?? "FINISHED",
      finalized: false,
    });
  }

  // Re-read to get the full updated record for the response
  const updated = await prisma.gameSession.findUnique({
    where: { id: game.id },
    select: { id: true, status: true, winnerId: true, winReason: true },
  });

  after(async () => {
    await Promise.all([
      notifyGame(game.id, {
        status: "FINISHED",
        winnerId: updated!.winnerId,
        winReason: updated!.winReason,
      }),
      finalization.restoredLobbyId
        ? notifyRestoredLobby(finalization.restoredLobbyId)
        : Promise.resolve(),
    ]);
  });

  return apiSuccess({
    id: updated!.id,
    status: updated!.status,
    winnerId: updated!.winnerId,
    winReason: updated!.winReason,
    winnerPerspective: getWinnerPerspective(updated!.winnerId, userId),
    finalized: true,
  });
}

async function handleConcede(gameId: string, userId: string) {
  const game = await prisma.gameSession.findFirst({
    where: {
      id: gameId,
      status: "IN_PROGRESS",
      OR: [{ player1Id: userId }, { player2Id: userId }],
    },
    select: { id: true, player1Id: true, player2Id: true },
  });

  if (!game) {
    return apiError("Active game not found", 404);
  }

  const winnerId = game.player1Id === userId ? game.player2Id : game.player1Id;

  const finalization = await finalizeGameResult({
    gameId: game.id,
    status: "FINISHED",
    winnerId,
    winReason: "Player conceded while disconnected",
    reasonCode: "FALLBACK_CONCEDE",
  });

  if (finalization.alreadyFinal) {
    const current = await prisma.gameSession.findUnique({
      where: { id: game.id },
      select: { id: true, status: true, winnerId: true, winReason: true },
    });
    return apiSuccess({
      id: game.id,
      status: current?.status ?? "FINISHED",
      winnerId: current?.winnerId ?? null,
      winReason: current?.winReason ?? null,
      winnerPerspective: getWinnerPerspective(
        current?.winnerId ?? null,
        userId
      ),
      canFallbackConcede: false,
    });
  }

  const updated = await prisma.gameSession.findUniqueOrThrow({
    where: { id: game.id },
    select: { id: true, status: true, winnerId: true, winReason: true },
  });

  after(async () => {
    await Promise.all([
      notifyGame(game.id, {
        status: "FINISHED",
        winnerId: updated.winnerId,
        winReason: updated.winReason,
      }),
      finalization.restoredLobbyId
        ? notifyRestoredLobby(finalization.restoredLobbyId)
        : Promise.resolve(),
    ]);
  });

  const winnerIndex = winnerId === game.player1Id ? 0 : 1;
  if (isGameWorkerConfigured()) {
    void gameWorkerFetch(`/game/${game.id}/notify-end`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        buildNotifyEndPayload(
          winnerIndex,
          updated.winReason ?? "Player conceded while disconnected"
        )
      ),
    }).catch(() => {});
  }

  return apiSuccess({
    id: updated.id,
    status: updated.status,
    winnerId: updated.winnerId,
    winReason: updated.winReason,
    winnerPerspective: getWinnerPerspective(updated.winnerId, userId),
    canFallbackConcede: false,
  });
}
