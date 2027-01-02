import { z } from "zod";
import type {
  GameAction,
  GameState,
  PromptOptions,
  ServerMessage,
} from "@shared/game-types";
import { LobbyRoomStateSchema } from "@/lib/validators/lobbies";
import type { SerializedNotification } from "@/types/realtime";

const SerializedUserSchema = z.object({
  id: z.string(),
  username: z.string().nullable(),
  name: z.string().nullable(),
  image: z.string().nullable(),
});

export const SerializedNotificationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  type: z.literal("FRIEND_REQUEST"),
  status: z.enum(["PENDING", "ACCEPTED", "DECLINED", "READ", "DISMISSED"]),
  actorUserId: z.string().nullable(),
  referenceId: z.string().nullable(),
  payload: z.json(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  actor: SerializedUserSchema.nullable(),
}) satisfies z.ZodType<SerializedNotification>;

export const SerializedMessageSchema = z.object({
  id: z.string(),
  fromUserId: z.string(),
  toUserId: z.string(),
  body: z.string(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
  fromUser: SerializedUserSchema,
});

const SerializedFriendRequestSchema = z.object({
  id: z.string(),
  fromUserId: z.string(),
  toUserId: z.string(),
  createdAt: z.string(),
  fromUser: SerializedUserSchema,
});

const SerializedFriendshipSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  user: SerializedUserSchema,
});

export const SerializedLobbyInviteSchema = z.object({
  id: z.string(),
  lobbyId: z.string(),
  fromUserId: z.string(),
  toUserId: z.string(),
  expiresAt: z.string(),
  createdAt: z.string(),
  fromUser: SerializedUserSchema,
  lobby: z.object({
    format: z.string(),
    mode: z.enum(["PVP", "SOLITAIRE", "PVCOMPUTER"]),
    hostUsername: z.string().nullable(),
    joinCode: z.string(),
  }),
});

export const PendingLobbyInvitesResponseSchema = z.object({
  data: z.array(SerializedLobbyInviteSchema),
});

export const RealtimeServerEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("message:new"),
    message: SerializedMessageSchema,
  }),
  z.object({
    type: z.literal("notification:created"),
    notification: SerializedNotificationSchema,
    unreadCount: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("notification:resolved"),
    notification: SerializedNotificationSchema,
    unreadCount: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("notification:updated"),
    notification: SerializedNotificationSchema,
    unreadCount: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("notification:read_all"),
    unreadCount: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("friend:request_received"),
    request: SerializedFriendRequestSchema,
  }),
  z.object({
    type: z.literal("friend:request_accepted"),
    request: SerializedFriendRequestSchema,
    friendship: SerializedFriendshipSchema,
  }),
  z.object({
    type: z.literal("friend:request_declined"),
    requestId: z.string(),
    toUserId: z.string(),
  }),
  z.object({ type: z.literal("friend:removed"), userId: z.string() }),
  z.object({
    type: z.literal("lobby:state_changed"),
    lobby: LobbyRoomStateSchema,
  }),
  z.object({
    type: z.literal("lobby:spectator_removed"),
    lobbyId: z.string(),
    reason: z.enum(["SPECTATING_DISABLED", "REMOVED_BY_HOST", "LOBBY_CLOSED"]),
  }),
  z.object({
    type: z.literal("lobby:guest_removed"),
    lobbyId: z.string(),
    hostName: z.string(),
  }),
  z.object({
    type: z.literal("game:status"),
    gameId: z.string(),
    status: z.enum(["IN_PROGRESS", "FINISHED", "ABANDONED"]),
    winnerId: z.string().nullable(),
    winReason: z.string().nullable(),
  }),
  z.object({ type: z.literal("presence:friend_online"), userId: z.string() }),
  z.object({
    type: z.literal("presence:friend_offline"),
    userId: z.string(),
    lastSeen: z.string(),
  }),
  z.object({
    type: z.literal("chat:typing_received"),
    fromUserId: z.string(),
    until: z.number(),
  }),
  z.object({
    type: z.literal("chat:read_to"),
    fromUserId: z.string(),
    throughCreatedAt: z.string(),
  }),
  z.object({
    type: z.literal("lobby:invite_received"),
    invite: SerializedLobbyInviteSchema,
  }),
  z.object({ type: z.literal("lobby:invite_declined"), inviteId: z.string() }),
  z.object({ type: z.literal("lobby:invite_canceled"), inviteId: z.string() }),
  z.object({
    type: z.literal("lobby:party_disbanded"),
    lobbyId: z.string(),
    hostName: z.string(),
  }),
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The shared game protocol does not yet export runtime schemas. These guards
// validate the fields consumed by this client; exhaustive shared schemas are
// tracked as a follow-up so the worker and app cannot drift independently.
const VisibleFieldCardSchema = z.looseObject({
  basePower: z.number().optional(),
  effectiveCost: z.number().optional(),
  effectivePower: z.number().optional(),
  powerDelta: z.number().optional(),
});
const VisibleHandCardSchema = z.looseObject({
  effectiveCost: z.number().optional(),
});
const VisiblePlayerSchema = z.looseObject({
  leader: VisibleFieldCardSchema.nullable().optional(),
  characters: z.array(VisibleFieldCardSchema.nullable()).optional(),
  hand: z.array(VisibleHandCardSchema).optional(),
});
const VisibleGameStateSchema = z.looseObject({
  status: z.string(),
  players: z.array(VisiblePlayerSchema),
});
const GameStateSchema = z.custom<GameState>(
  (value) => VisibleGameStateSchema.safeParse(value).success
);
const GameActionSchema = z.custom<GameAction>(
  (value) => isRecord(value) && typeof value.type === "string"
);
const PromptOptionsSchema = z.custom<PromptOptions>(isRecord);
const UndoViewSchema = z.object({
  mode: z.enum(["LEGACY", "UNLIMITED", "ASK_AFTER_REVEAL"]),
  kind: z.enum(["free", "ask", "none"]),
  reason: z
    .enum(["REVEAL", "OPPONENT_ASKED", "OPPONENT_ACTED", "TURN_CHANGED"])
    .optional(),
  stepLabel: z.string().optional(),
  request: z
    .object({
      requester: z.union([z.literal(0), z.literal(1)]),
      stepLabel: z.string(),
    })
    .nullable(),
});
const SpectatorDisplayIdentitySchema = z.object({
  id: z.string(),
  displayName: z.string(),
});

export const GameServerMessageSchema: z.ZodType<ServerMessage> =
  z.discriminatedUnion("type", [
    z.object({
      type: z.literal("game:state"),
      state: GameStateSchema,
      canUndo: z.boolean().optional(),
      undo: UndoViewSchema.optional(),
    }),
    z.object({
      type: z.literal("game:update"),
      state: GameStateSchema,
      action: GameActionSchema.optional(),
      canUndo: z.boolean().optional(),
      undo: UndoViewSchema.optional(),
    }),
    z.object({
      type: z.literal("game:undo"),
      playerIndex: z.union([z.literal(0), z.literal(1)]),
      canUndo: z.boolean(),
    }),
    z.object({
      type: z.literal("game:prompt"),
      options: PromptOptionsSchema,
      promptId: z.string().optional(),
    }),
    z.object({ type: z.literal("game:error"), message: z.string() }),
    z.object({
      type: z.literal("action:rejected"),
      action: GameActionSchema,
      reason: z.string(),
    }),
    z.object({
      type: z.literal("game:over"),
      winner: z.union([z.literal(0), z.literal(1)]).nullable(),
      reason: z.string(),
    }),
    z.object({
      type: z.literal("game:player_disconnected"),
      playerIndex: z.union([z.literal(0), z.literal(1)]),
    }),
    z.object({
      type: z.literal("game:player_reconnected"),
      playerIndex: z.union([z.literal(0), z.literal(1)]),
    }),
    z.object({
      type: z.literal("game:spectator_joined"),
      spectator: SpectatorDisplayIdentitySchema,
    }),
    z.object({
      type: z.literal("game:spectator_left"),
      spectator: SpectatorDisplayIdentitySchema,
      cause: z.enum(["DEPARTED", "EJECTED"]),
    }),
  ]);
