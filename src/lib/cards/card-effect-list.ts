import type { EffectFacetTag } from "@shared/effect-facets";

/**
 * The short, friendly card effect list for the Cards sidebar (OPT-1137).
 *
 * Each entry maps to Tier 1 tags from `shared/effect-facets.ts`; a card matches
 * when it carries any of them. "No effect" has no tag, so it reads the printed
 * text instead. What each mapping leaves out, and why, is documented in
 * docs/cards/EFFECT-FACET-TAXONOMY.md under "Card effect list".
 *
 * Ids are part of the URL contract (`?effects=on_play,draw`).
 */
export interface CardEffectDefinition {
  id: string;
  label: string;
  /** `null` marks "No effect". */
  tags: readonly EffectFacetTag[] | null;
}

export const CARD_EFFECTS = [
  { id: "on_play", label: "On Play", tags: ["trigger:on_play"] },
  {
    id: "when_attacking",
    label: "When Attacking",
    tags: ["trigger:when_attacking"],
  },
  {
    id: "activate_main",
    label: "Activate: Main",
    tags: ["trigger:activate_main"],
  },
  {
    id: "counter",
    label: "Counter",
    tags: ["trigger:counter", "trigger:counter_event"],
  },
  { id: "trigger", label: "Trigger", tags: ["trigger:trigger"] },
  { id: "on_ko", label: "On K.O.", tags: ["trigger:on_ko"] },
  { id: "ko", label: "K.O.", tags: ["removal:ko", "removal:ko:wipe"] },
  {
    id: "bounce",
    label: "Bounce",
    tags: ["removal:bounce", "removal:bounce:wipe"],
  },
  { id: "draw", label: "Draw", tags: ["hand:draw"] },
  {
    id: "search_deck",
    label: "Search deck",
    // `search_trash` is also a deck search; it trashes the cards not taken.
    tags: ["hand:search", "hand:search_trash"],
  },
  {
    id: "play_from_trash",
    label: "Play from trash",
    tags: ["hand:play_from_trash"],
  },
  { id: "don_ramp", label: "DON!! ramp", tags: ["don:ramp", "don:ramp:self"] },
  {
    id: "add_to_life",
    label: "Add to Life",
    tags: ["life:add", "life:add:self"],
  },
  {
    id: "power_up",
    label: "Power up",
    tags: ["stat:power_up", "stat:power_up:self"],
  },
  {
    id: "power_down",
    label: "Power down",
    tags: ["stat:power_down", "stat:power_down:opponent", "stat:power_to_zero"],
  },
  { id: "rest", label: "Rest", tags: ["state:rest", "state:rest:opponent"] },
  {
    id: "blocker",
    label: "Blocker",
    tags: ["keyword:blocker", "keyword:blocker:granted"],
  },
  {
    id: "rush",
    label: "Rush",
    tags: [
      "keyword:rush",
      "keyword:rush:granted",
      "keyword:rush_character",
      "keyword:rush_character:granted",
    ],
  },
  {
    id: "double_attack",
    label: "Double Attack",
    tags: ["keyword:double_attack", "keyword:double_attack:granted"],
  },
  {
    id: "banish",
    label: "Banish",
    tags: ["keyword:banish", "keyword:banish:granted"],
  },
  { id: "no_effect", label: "No effect", tags: null },
] as const satisfies readonly CardEffectDefinition[];

export type CardEffectId = (typeof CARD_EFFECTS)[number]["id"];

/** The effects a card has. A card with no effect has none, rather than "No
 *  effect". */
export function listCardEffects(effectTags: readonly string[]) {
  return CARD_EFFECTS.filter(({ tags }) =>
    tags?.some((tag) => effectTags.includes(tag))
  );
}
