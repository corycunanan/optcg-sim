/**
 * POST /api/lobbies/[id]/start — Host-only explicit game start.
 *
 * Validates mode-aware room prerequisites, runs deck legality for both seats,
 * creates the GameSession, and initializes the Durable Object.
 */

import { after, NextRequest } from "next/server";
import type { LobbyStatus } from "@prisma/client";
import { requireAuth, apiError, apiSuccess } from "@/lib/api-response";
import { prisma } from "@/lib/db";
import { apiLimiter } from "@/lib/rate-limit";
import { buildGameInitPayload } from "@/lib/game/init-payload";
import {
  gameWorkerFetch,
  isGameWorkerConfigured,
} from "@/lib/game-worker/client";
import {
  DECK_INVALID_CODE,
  DeckInvalidError,
  DeckNotFoundError,
  requirePlayableDeck,
} from "@/lib/decks/playable";
import { buildLobbyRoomState } from "@/lib/lobbies/build-state";
import { cancelPendingLobbyInvites } from "@/lib/lobbies/cancel-invites";
import { notifyLobby } from "@/lib/realtime/fanout-lobby";
import { resolvePregameMode } from "@shared/game-init";

type RouteContext = { params: Promise<{ id: string }> };

type StartSeatConfig = {
  player1Id: string;
  player2Id: string;
  player1DeckId: string;
  player2DeckId: string;
  player1DeckOwnerId: string;
  player2DeckOwnerId: string;
};

export async function POST(_request: NextRequest, { params }: RouteContext) {
  const authResult = await requireAuth();
  if (authResult instanceof Response) return authResult;
  const { userId } = authResult;

  const { limited } = await apiLimiter.check(`lobby-start:${userId}`);
  if (limited) {
    return apiError("Too many requests. Try again later.", 429);
  }

  try {
    const { id } = await params;
    const lobby = await prisma.lobby.findUnique({
      where: { id },
      include: {
        guest: true,
        gameSessions: {
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
          take: 1,
          select: { id: true },
        },
      },
    });

    if (!lobby || lobby.status === "CLOSED") {
      return apiError("Lobby not found", 404);
    }

    if (lobby.hostUserId !== userId) {
      return apiError("Forbidden", 403);
    }

    if (lobby.status === "IN_GAME") {
      return apiError("Lobby already started", 409, {
        code: "ALREADY_STARTED",
        gameId: lobby.gameSessions[0]?.id ?? null,
      });
    }

    if (lobby.mode === "PVCOMPUTER") {
      return apiError("PVComputer mode is not yet implemented", 501);
    }

    if (!isGameWorkerConfigured()) {
      console.error("[lobbies:start] game worker configuration missing");
      return apiError("Game server not configured", 503);
    }

    const seatConfig = validateStartPrerequisites(lobby);
    if (seatConfig instanceof Response) return seatConfig;

    const player1PlayableDeck = await requirePlayableDeck(
      seatConfig.player1DeckId,
      seatConfig.player1DeckOwnerId,
    );
    const player2PlayableDeck = await requirePlayableDeck(
      seatConfig.player2DeckId,
      seatConfig.player2DeckOwnerId,
    );

    const pregameMode = resolvePregameMode(
      lobby.mode,
      lobby.pregameMode,
      false,
    );
    if (pregameMode === null) {
      throw new Error("Stored lobby pregame mode normalization failed");
    }

    const startResult = await prisma.$transaction(async (tx) => {
      const statusLock = await tx.lobby.updateMany({
        where: {
          id: lobby.id,
          status: lobby.status,
          revision: lobby.revision,
        },
        data: { status: "IN_GAME", revision: { increment: 1 } },
      });

      if (statusLock.count !== 1) {
        const existing = await tx.gameSession.findFirst({
          where: { lobbyId: lobby.id },
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
          select: { id: true },
        });
        return { gameSession: existing, created: false };
      }

      const created = await tx.gameSession.create({
        data: {
          lobbyId: lobby.id,
          player1Id: seatConfig.player1Id,
          player2Id: seatConfig.player2Id,
          player1DeckId: seatConfig.player1DeckId,
          player2DeckId: seatConfig.player2DeckId,
          format: lobby.format,
          mode: lobby.mode,
          pregameMode,
          status: "IN_PROGRESS",
        },
        select: { id: true },
      });
      return { gameSession: created, created: true };
    });

    if (!startResult.gameSession) {
      return apiError("Lobby already started", 409, {
        code: "ALREADY_STARTED",
        gameId: null,
      });
    }

    if (!startResult.created) {
      return apiError("Lobby already started", 409, {
        code: "ALREADY_STARTED",
        gameId: startResult.gameSession.id,
      });
    }

    const payload = buildGameInitPayload({
      gameId: startResult.gameSession.id,
      format: lobby.format,
      mode: lobby.mode,
      pregameMode,
      undoMode: lobby.undoMode,
      player1: {
        userId: seatConfig.player1Id,
        leader: player1PlayableDeck.leader,
        deck: player1PlayableDeck.deck,
      },
      player2: {
        userId: seatConfig.player2Id,
        leader: player2PlayableDeck.leader,
        deck: player2PlayableDeck.deck,
      },
    });

    let workerRes: Response;
    try {
      workerRes = await gameWorkerFetch(
        `/game/${startResult.gameSession.id}/init`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );
    } catch (error) {
      console.error("[lobbies:start] worker init request failed", error);
      await rollbackFailedStart(
        lobby.id,
        startResult.gameSession.id,
        lobby.status,
      );
      return apiError("Failed to initialize game server", 502);
    }

    if (!workerRes.ok) {
      const workerErr = await workerRes.text().catch(() => "unknown");
      console.error(
        `[lobbies:start] worker init failed with status ${workerRes.status}`,
        workerErr,
      );
      await rollbackFailedStart(
        lobby.id,
        startResult.gameSession.id,
        lobby.status,
      );
      return apiError("Failed to initialize game server", 502);
    }

    after(async () => {
      // Any C-style "third invite" still pending when the host starts: cancel
      // it and tell the recipient. Per the ticket's E2E spec.
      await cancelPendingLobbyInvites(lobby.id);

      const state = await buildLobbyRoomState(lobby.id);
      if (!state) return;
      // Host (actor) navigates to the game from this route's response;
      // the guest learns from the push that gameId is set.
      await notifyLobby(state, { actorUserId: userId });
    });

    return apiSuccess({ gameId: startResult.gameSession.id });
  } catch (error) {
    if (error instanceof DeckNotFoundError) {
      return apiError("Deck not found", 404);
    }
    if (error instanceof DeckInvalidError) {
      return apiError("Deck is not playable", 422, {
        code: DECK_INVALID_CODE,
        details: error.details,
      });
    }
    console.error("[lobbies:start] failed", error);
    return apiError("Failed to start lobby", 500);
  }
}

async function rollbackFailedStart(
  lobbyId: string,
  gameSessionId: string,
  previousStatus: LobbyStatus,
): Promise<void> {
  try {
    await prisma.$transaction([
      prisma.gameSession.delete({ where: { id: gameSessionId } }),
      prisma.lobby.update({
        where: { id: lobbyId },
        data: {
          status: previousStatus,
          revision: { increment: 1 },
        },
      }),
    ]);
  } catch (error) {
    console.error("[lobbies:start] rollback failed", error);
    return;
  }

  after(async () => {
    const state = await buildLobbyRoomState(lobbyId);
    if (!state) return;
    // Both players may have observed the transient IN_GAME snapshot through
    // reconciliation, so the restored pre-game state must reach both seats.
    await notifyLobby(state);
  });
}

function validateStartPrerequisites(lobby: {
  id: string;
  status: string;
  mode: "PVP" | "SOLITAIRE" | "PVCOMPUTER";
  hostUserId: string;
  hostDeckId: string | null;
  hostReady: boolean;
  guest: {
    userId: string;
    deckId: string | null;
    guestReady: boolean;
  } | null;
}): StartSeatConfig | Response {
  const missing: string[] = [];

  if (lobby.mode === "PVP") {
    if (lobby.status !== "READY") missing.push("lobby.status");
    if (!lobby.guest || lobby.guest.userId === lobby.hostUserId) {
      missing.push("guest");
    }
    if (!lobby.hostDeckId) missing.push("hostDeckId");
    if (!lobby.guest?.deckId) missing.push("guestDeckId");
    if (!lobby.hostReady) missing.push("hostReady");
    if (!lobby.guest?.guestReady) missing.push("guestReady");

    if (
      missing.length > 0 ||
      !lobby.guest ||
      !lobby.hostDeckId ||
      !lobby.guest.deckId
    ) {
      return apiError("Lobby is not ready to start", 409, {
        code: "LOBBY_NOT_READY",
        details: { missing },
      });
    }

    return {
      player1Id: lobby.hostUserId,
      player2Id: lobby.guest.userId,
      player1DeckId: lobby.hostDeckId,
      player2DeckId: lobby.guest.deckId,
      player1DeckOwnerId: lobby.hostUserId,
      player2DeckOwnerId: lobby.guest.userId,
    };
  }

  // Solitaire seats both ends of the table with the host, so readiness has no
  // second party to signal to and the room never surfaces a ready control
  // (OPT-657). A deck on each side is the whole prerequisite; `hostReady` is
  // deliberately ignored here and stays whatever the last mode switch left.
  if (!lobby.hostDeckId) missing.push("hostDeckId");
  if (!lobby.guest || lobby.guest.userId !== lobby.hostUserId) {
    missing.push("hostGuestSeat");
  }
  if (!lobby.guest?.deckId) missing.push("guestDeckId");

  if (
    missing.length > 0 ||
    !lobby.guest ||
    !lobby.hostDeckId ||
    !lobby.guest.deckId
  ) {
    return apiError("Lobby is not ready to start", 409, {
      code: "LOBBY_NOT_READY",
      details: { missing },
    });
  }

  return {
    player1Id: lobby.hostUserId,
    player2Id: lobby.hostUserId,
    player1DeckId: lobby.hostDeckId,
    player2DeckId: lobby.guest.deckId,
    player1DeckOwnerId: lobby.hostUserId,
    player2DeckOwnerId: lobby.hostUserId,
  };
}
