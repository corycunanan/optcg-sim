import { expect } from "vitest";

/**
 * Frozen historic corpora predate the effect source on CARD_DRAWN
 * (`effectSourceCardId`, which names the card whose effect made the player
 * draw so the event log can say so). Assert the field's contract on every
 * such event, then omit it on a comparison copy so the rest of the replay
 * still matches byte for byte.
 */
export function withoutAssertedDrawSource<T>(value: T): T {
  const copy = structuredClone(value);
  function visit(node: unknown): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const raw = node as Record<string, unknown>;
    const payload = raw.payload as Record<string, unknown> | undefined;
    if (payload && typeof payload === "object" && raw.type === "CARD_DRAWN" && "effectSourceCardId" in payload) {
      expect(typeof payload.effectSourceCardId).toBe("string");
      expect(payload.effectSourceCardId).not.toBe("");
      delete payload.effectSourceCardId;
    }
    for (const child of Object.values(raw)) visit(child);
  }
  visit(copy);
  return copy;
}
