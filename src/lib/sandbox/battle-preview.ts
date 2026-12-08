// Sandbox battle preview (OPT-1122). Live games get `battlePreview` from the
// worker's per-player projection (workers/game/src/session/visibility.ts).
// The sandbox runs without a worker, so it builds the same preview here from
// the full state it already holds, for the player at the bottom of the board.
// The sandbox is a local tool: the preview is not filtered for the opponent.

import type { CardData, GameState as EngineGameState } from "@engine/types";
import { buildBattlePreview } from "@engine/engine/battle-preview";
import type { BattlePreview, GameState } from "@shared/game-types";

export function sandboxBattlePreview(
  state: GameState,
  myIndex: 0 | 1,
  cardDb: Map<string, CardData>
): BattlePreview | null {
  if (!state.turn.battle) return null;
  try {
    // Scripted scenarios fold events into a shared-shape state; the preview
    // reads only fields both shapes carry.
    return buildBattlePreview(state as EngineGameState, myIndex, cardDb);
  } catch (error) {
    console.warn("[SANDBOX_BATTLE_PREVIEW] could not build preview", error);
    return null;
  }
}
