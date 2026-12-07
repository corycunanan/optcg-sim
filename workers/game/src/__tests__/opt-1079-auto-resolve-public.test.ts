/**
 * OPT-1079 — auto-resolve only for public reasons, and never auto-pay a cost
 * (docs/design/PROMPT-SPEC.md §9).
 *
 * Three rules are pinned here:
 *
 * 1. A prompt with one possible answer resolves on its own and writes an
 *    "Auto-resolved" line naming the action.
 * 2. A cost is never auto-paid, even at exactly N of N candidates — the
 *    player still stages and confirms the payment.
 * 3. A prompt is skipped only for a public reason. The guard at the bottom
 *    keeps every "Auto-resolved" line's wording on a reviewed list, so a new
 *    site cannot quietly name a card held in a hand, a deck or Life.
 */

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { CardInstance, GameState, PlayerState } from "../types.js";
import type { Cost, EffectBlock, SimpleCost } from "../engine/effect-types.js";
import { createTestCardDb, createBattleReadyState, CARDS } from "./helpers.js";
import { payCostsWithSelection } from "../engine/effect-resolver/cost-handler.js";
import { resumeFromStack } from "../engine/effect-resolver/index.js";
import { resolverExecutionServices } from "../engine/effect-resolver/resolver.js";

const SOURCE_CHAR_ID = "char-0-v1";

function block(costs: Cost[]): EffectBlock {
  return {
    id: "opt1079-block",
    category: "activate",
    trigger: { keyword: "ACTIVATE_MAIN" },
    costs,
    actions: [{ type: "DRAW", params: { amount: 1 } }],
    flags: { optional: true },
  } as EffectBlock;
}

function card(cardId: string, suffix: string, zone: "TRASH" | "HAND"): CardInstance {
  return {
    instanceId: `${zone.toLowerCase()}-${suffix}`,
    cardId,
    zone,
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: 0,
    owner: 0,
  };
}

function withZone(state: GameState, zone: "trash" | "hand", cards: CardInstance[]): GameState {
  const players = [...state.players] as [PlayerState, PlayerState];
  players[0] = { ...players[0], [zone]: cards };
  return { ...state, players };
}

const pay = (state: GameState, costs: Cost[], cardDb: Map<string, never>) =>
  payCostsWithSelection(state, costs, 0, 0, cardDb as never, SOURCE_CHAR_ID, block(costs), resolverExecutionServices);

describe("OPT-1079: a cost is never auto-paid", () => {
  it("a trash-to-deck cost with exactly 1 of 1 candidate is staged, not paid", () => {
    const cardDb = createTestCardDb();
    const state = withZone(createBattleReadyState(cardDb), "trash", [card(CARDS.VANILLA.id, "a", "TRASH")]);
    const costs = [{ type: "PLACE_FROM_TRASH_TO_DECK", amount: 1 } as SimpleCost as Cost];

    const result = pay(state, costs, cardDb as never);

    expect(result.cannotPay).toBeFalsy();
    expect(result.pendingPrompt?.options.promptType).toBe("SELECT_TARGET");
    if (result.pendingPrompt?.options.promptType === "SELECT_TARGET") {
      // The forced pool is offered in full, with the count pinned to it.
      expect(result.pendingPrompt.options.validTargets).toEqual(["trash-a"]);
      expect(result.pendingPrompt.options.countMin).toBe(1);
      expect(result.pendingPrompt.options.countMax).toBe(1);
    }
    // Nothing has moved: the payment waits on the player.
    expect(result.state.players[0].trash).toHaveLength(1);
    expect(result.state.players[0].deck).toEqual(state.players[0].deck);
  });

  it("a trash-to-deck cost with exactly 3 of 3 candidates is staged, not paid", () => {
    const cardDb = createTestCardDb();
    const state = withZone(createBattleReadyState(cardDb), "trash", [
      card(CARDS.VANILLA.id, "a", "TRASH"),
      card(CARDS.RUSH.id, "b", "TRASH"),
      card(CARDS.BLOCKER.id, "c", "TRASH"),
    ]);
    const costs = [{ type: "PLACE_FROM_TRASH_TO_DECK", amount: 3 } as SimpleCost as Cost];

    const result = pay(state, costs, cardDb as never);

    expect(result.cannotPay).toBeFalsy();
    // Several cards and no shuffle: the confirm is the arrange step, which is
    // where this payment is staged (rule 3-1-7, "in any order").
    expect(result.pendingPrompt?.options.promptType).toBe("ARRANGE_TOP_CARDS");
    expect(result.state.players[0].trash).toHaveLength(3);
  });

  it("a hand-trash cost with exactly 1 card in hand is staged, not paid", () => {
    const cardDb = createTestCardDb();
    const state = withZone(createBattleReadyState(cardDb), "hand", [card(CARDS.VANILLA.id, "h", "HAND")]);
    const costs = [{ type: "TRASH_FROM_HAND", amount: 1 } as SimpleCost as Cost];

    const result = pay(state, costs, cardDb as never);

    expect(result.cannotPay).toBeFalsy();
    expect(result.pendingPrompt?.options.promptType).toBe("SELECT_TARGET");
    if (result.pendingPrompt?.options.promptType === "SELECT_TARGET") {
      expect(result.pendingPrompt.options.validTargets).toEqual(["hand-h"]);
    }
    // The card is still in hand: it leaves only on Confirm.
    expect(result.state.players[0].hand).toHaveLength(1);
  });

  it("the confirmed payment completes and leaves no prompt behind", () => {
    const cardDb = createTestCardDb();
    const state = withZone(createBattleReadyState(cardDb), "trash", [card(CARDS.VANILLA.id, "a", "TRASH")]);
    const costs = [{ type: "PLACE_FROM_TRASH_TO_DECK", amount: 1 } as SimpleCost as Cost];

    const staged = pay(state, costs, cardDb as never);
    const done = resumeFromStack(
      staged.state,
      { type: "SELECT_TARGET", selectedInstanceIds: ["trash-a"] },
      cardDb,
    );

    expect(done.pendingPrompt).toBeUndefined();
    expect(done.state.players[0].trash).toHaveLength(0);
  });
});

/**
 * Every "Auto-resolved" line the engine can write, with the public fact that
 * justifies skipping the prompt. A line may name a count, a zone end or a
 * number, never a card the opponent cannot see. Adding a site means adding it
 * here with its public reason — that review is the point of this test.
 */
const AUTO_RESOLVED_SITES: { site: string; detail: RegExp; publicReason: string }[] = [
  {
    site: "engine/effect-resolver/resolver.ts",
    detail: /Skipped an optional effect with no legal target/,
    publicReason:
      "The fixed reference chain points at cards on the field (or at nothing). Both players can see that the target is gone.",
  },
  {
    site: "engine/effect-resolver/resume/deck.ts",
    detail: /Placed 1 card on the \$\{.*\} of the deck/,
    publicReason:
      "One leftover card and one fixed end of the deck. The count and the end are public; the card's face is not named.",
  },
  {
    site: "engine/effect-resolver/resume/deck.ts",
    detail: /Trashed the other \$\{cardCount\(/,
    publicReason:
      "Trash order is free (rule 3-5-2), so there was no order to choose. The count is public and the cards become public in the trash.",
  },
  {
    site: "engine/effect-resolver/resume/deck.ts",
    detail: /Returned the other \$\{cardCount\(/,
    publicReason:
      "The prompt carried restOrderMatters: false — a shuffle or a full-deck search makes the order moot. Only the count is named.",
  },
  {
    site: "engine/effect-resolver/actions/life.ts",
    detail: /Added \$\{cardCount\(.*\)\} to an empty Life \(top and bottom are the same\)/,
    publicReason:
      "An empty Life area is public, and top and bottom of an empty stack are the same placement.",
  },
  {
    site: "engine/effect-resolver/actions/choice.ts",
    detail: /Chose \$\{values\[0\]\}, the only legal value/,
    publicReason:
      "The legal range comes from the printed effect and public board values, not from a hidden card.",
  },
];

const SRC = fileURLToPath(new URL("..", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === "__tests__" || name === "schemas") return [];
      return sourceFiles(path);
    }
    if (!name.endsWith(".ts") || name.endsWith(".test.ts") || name.includes(".generated.")) return [];
    return [path];
  });
}

describe("OPT-1079: a prompt is skipped only for a public reason", () => {
  it("every auto-resolve site in the engine is on the reviewed list", () => {
    const calls: { site: string; text: string }[] = [];
    for (const file of sourceFiles(join(SRC, "engine"))) {
      const source = readFileSync(file, "utf8");
      // The call sites pass their detail as the third argument, on its own
      // line, after `state`/`nextState` and the player index.
      const pattern = /promptAutoResolvedEvent\(\s*[^)]*?\n\s*((?:`[^`]*`)|(?:"[^"]*"))/g;
      for (const match of source.matchAll(pattern)) {
        calls.push({ site: relative(SRC, file), text: match[1] });
      }
    }

    expect(calls.length).toBe(AUTO_RESOLVED_SITES.length);
    for (const call of calls) {
      const reviewed = AUTO_RESOLVED_SITES.find(
        (entry) => entry.site === call.site && entry.detail.test(call.text),
      );
      expect(
        reviewed,
        `Unreviewed auto-resolve line in ${call.site}: ${call.text}. Add it to AUTO_RESOLVED_SITES with the public fact that makes skipping the prompt safe, or keep the prompt.`,
      ).toBeTruthy();
    }
  });

  it("no auto-resolve line interpolates a card's identity", () => {
    // Check the detail text each call site actually passes, not the reviewed
    // pattern: a site can keep its reviewed phrase and still append a name.
    const texts: string[] = [];
    for (const file of sourceFiles(join(SRC, "engine"))) {
      const source = readFileSync(file, "utf8");
      const pattern = /promptAutoResolvedEvent\(\s*[^)]*?\n\s*((?:`[^`]*`)|(?:"[^"]*"))/g;
      for (const match of source.matchAll(pattern)) texts.push(match[1]);
    }
    expect(texts.length).toBe(AUTO_RESOLVED_SITES.length);
    for (const text of texts) {
      expect(text).not.toMatch(/cardId|cardName|\.name\b/);
    }
    for (const entry of AUTO_RESOLVED_SITES) {
      expect(entry.publicReason.length).toBeGreaterThan(0);
    }
  });
});
