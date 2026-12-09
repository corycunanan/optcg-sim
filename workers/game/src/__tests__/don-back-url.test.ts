import { describe, expect, it } from "vitest";
import { buildInitialState } from "../engine/setup.js";
import { promoteGameStateForWriter } from "../session/persistence.js";
import { validateGameInitPayload } from "../util/validate.js";
import { createTestPayload } from "./helpers.js";

// DON!! card back from deck customization: carried app -> worker -> player
// state, and only present when the deck chose one, so games on the default
// back keep the player shape (and replay hashes) they had before the field.
describe("DON!! back URL", () => {
  it("carries a chosen DON!! back into the player's state", () => {
    const payload = createTestPayload();
    payload.player1.donBackUrl = "/images/card-sleeves/Nami.jpg";
    const validated = validateGameInitPayload(payload);
    expect(validated.player1.donBackUrl).toBe("/images/card-sleeves/Nami.jpg");
    expect(validated.player2).not.toHaveProperty("donBackUrl");

    const { state } = buildInitialState(validated);
    expect(state.players[0].donBackUrl).toBe("/images/card-sleeves/Nami.jpg");
    expect(state.players[1]).not.toHaveProperty("donBackUrl");
    // The persisted-state schema (strict) accepts it on save and load.
    const stored = promoteGameStateForWriter(state, "state");
    expect(stored.players[0].donBackUrl).toBe("/images/card-sleeves/Nami.jpg");
  });

  it("leaves the field off when the deck keeps the default DON!! back", () => {
    const payload = createTestPayload();
    payload.player1.donBackUrl = null;
    const { state } = buildInitialState(validateGameInitPayload(payload));
    expect(state.players[0]).not.toHaveProperty("donBackUrl");
    expect(state.players[1]).not.toHaveProperty("donBackUrl");
  });

  it("rejects a non-string DON!! back at the worker boundary", () => {
    const payload = createTestPayload() as unknown as {
      player1: Record<string, unknown>;
    };
    payload.player1.donBackUrl = 42;
    expect(() => validateGameInitPayload(payload)).toThrow(
      "PlayerInitData fields are invalid",
    );
  });
});
