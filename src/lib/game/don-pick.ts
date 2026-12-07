import type {
  DonInstance,
  PlayerChoicePrompt,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import type { TargetCardSelectionState } from "./target-selection";

/**
 * On-board DON!! picks for PLAYER_CHOICE prompts (Prompt Spec §8, OPT-1045,
 * OPT-1104). The server still offers named choices; the player clicks DON!!
 * where they sit instead, and the staged DON!! map back onto the one choice
 * id that describes them. Every DON!! prompt is click to stage, Confirm to
 * commit, Reset to clear: nothing is sent when the prompt opens.
 *
 * The server stays the authority: a selection that maps to no offered,
 * enabled choice cannot be confirmed.
 */

export type DonPickKind =
  /** DON!! −N costs and effect returns with exact ids (`don-return-ids:`). */
  | "identity-return"
  /** Field returns described by per-bucket counts (`don-return:`). */
  | "field-return"
  /** "Rest any number" costs (`don-rest:N`). */
  | "rest-count";

export interface DonPickSpec {
  kind: DonPickKind;
  /** Every DON!! the prompt may take, cost area and given alike. */
  candidateIds: string[];
  countMin: number;
  countMax: number;
  /** The prompt accepts `skip` (Prompt Spec §8 "Skip when optional"). */
  skippable: boolean;
  headline: string;
  helper: string;
  /** The offered choice id for the staged DON!!, or null if none matches. */
  resolveChoice: (selectedIds: readonly string[]) => string | null;
}

function enabledChoiceIds(prompt: PlayerChoicePrompt): Set<string> {
  return new Set(
    prompt.choices.filter((choice) => !choice.disabled).map((choice) => choice.id),
  );
}

/** Only a server-offered enabled choice can be submitted. Order in a choice
 * ID follows the server's canonical donor order, not the UI's grouping. */
export function matchingDonIdentityChoice(
  choices: PlayerChoicePrompt["choices"],
  ids: readonly string[],
): string | null {
  const selected = new Set(ids);
  if (ids.length === 0 || selected.size !== ids.length) return null;
  for (const choice of choices) {
    if (choice.disabled || !choice.id.startsWith("don-return-ids:")) continue;
    try {
      const offered: unknown = JSON.parse(choice.id.slice("don-return-ids:".length));
      if (
        Array.isArray(offered) &&
        offered.length === selected.size &&
        new Set(offered).size === offered.length &&
        offered.every((id) => typeof id === "string" && selected.has(id))
      ) {
        return choice.id;
      }
    } catch {
      /* Malformed or stale options are never submitted. */
    }
  }
  return null;
}

function returnHeadline(countMin: number, countMax: number): string {
  if (countMin === countMax) return `Return ${countMax} DON!! to your DON!! deck`;
  if (countMin === 1) return "Return 1 or more DON!! to your DON!! deck";
  return `Return ${countMin} to ${countMax} DON!! to your DON!! deck`;
}

function returnHelper(countMin: number, countMax: number, available: number): string {
  if (countMin === countMax) return `Select ${countMax} from your DON!! cards`;
  if (countMin === 1 && countMax >= available) return "Select 1 or more from your DON!! cards";
  return `Select ${countMin} to ${countMax} from your DON!! cards`;
}

function identityReturnSpec(prompt: PlayerChoicePrompt): DonPickSpec | null {
  const picker = prompt.donIdentityReturn;
  if (!picker || picker.groups.length === 0) return null;
  const candidateIds = picker.groups.flatMap((group) => group.donIds);
  const groupOf = new Map<string, number>();
  picker.groups.forEach((group, index) => {
    for (const id of group.donIds) groupOf.set(id, index);
  });
  return {
    kind: "identity-return",
    candidateIds,
    countMin: picker.countMin,
    countMax: picker.countMax,
    // OPT-1080: Skip also declines an optional effect this pick opened.
    skippable: !!(prompt.confirmOrSkip || prompt.skipDeclinesEffect),
    headline: returnHeadline(picker.countMin, picker.countMax),
    helper: returnHelper(picker.countMin, picker.countMax, candidateIds.length),
    resolveChoice: (selectedIds) => {
      // DON!! in one group are interchangeable: only the count per group
      // matters, and the server names a group's first N.
      const counts = picker.groups.map(() => 0);
      for (const id of selectedIds) {
        const group = groupOf.get(id);
        if (group === undefined) return null;
        counts[group] += 1;
      }
      const ids = picker.groups.flatMap((group, index) =>
        group.donIds.slice(0, counts[index]),
      );
      return matchingDonIdentityChoice(prompt.choices, ids);
    },
  };
}

function findHost(player: PlayerState, instanceId: string) {
  if (player.leader?.instanceId === instanceId) return player.leader;
  return player.characters.find((card) => card?.instanceId === instanceId) ?? null;
}

function fieldReturnSpec(
  prompt: PlayerChoicePrompt,
  me: PlayerState | null,
): DonPickSpec | null {
  const donReturn = prompt.donReturn;
  if (!donReturn || !me) return null;
  const bucketOf = new Map<string, string>();
  for (const source of donReturn.sources) {
    let pool: readonly DonInstance[] = [];
    if (source.kind === "COST_ACTIVE") {
      pool = me.donCostArea.filter((d) => d.state === "ACTIVE" && !d.attachedTo);
    } else if (source.kind === "COST_RESTED") {
      pool = me.donCostArea.filter((d) => d.state === "RESTED" && !d.attachedTo);
    } else {
      pool = findHost(me, source.id)?.attachedDon ?? [];
    }
    for (const don of pool.slice(0, source.max)) bucketOf.set(don.instanceId, source.id);
  }
  if (bucketOf.size === 0) return null;
  const offered = enabledChoiceIds(prompt);
  const { count } = donReturn;
  return {
    kind: "field-return",
    candidateIds: [...bucketOf.keys()],
    countMin: count,
    countMax: count,
    // OPT-1080: Skip also declines an optional effect this pick opened.
    skippable: !!(prompt.confirmOrSkip || prompt.skipDeclinesEffect),
    headline: returnHeadline(count, count),
    helper: returnHelper(count, count, bucketOf.size),
    resolveChoice: (selectedIds) => {
      if (selectedIds.length !== count) return null;
      const counts = new Map<string, number>();
      for (const id of selectedIds) {
        const bucket = bucketOf.get(id);
        if (!bucket) return null;
        counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
      }
      const active = counts.get("cost-active") ?? 0;
      const attached = donReturn.sources
        .filter((source) => source.kind === "ATTACHED" && (counts.get(source.id) ?? 0) > 0)
        .map((source) => `${source.id}=${counts.get(source.id)}`)
        .join(",");
      const id = attached
        ? `don-return:${active}:${count}:${attached}`
        : `don-return:${active}:${count}`;
      return offered.has(id) ? id : null;
    },
  };
}

const DON_REST_PREFIX = "don-rest:";

function restCountSpec(
  prompt: PlayerChoicePrompt,
  me: PlayerState | null,
): DonPickSpec | null {
  const amounts = prompt.choices
    .filter((choice) => !choice.disabled && choice.id.startsWith(DON_REST_PREFIX))
    .map((choice) => Number(choice.id.slice(DON_REST_PREFIX.length)));
  const others = prompt.choices.filter(
    (choice) => !choice.id.startsWith(DON_REST_PREFIX) && choice.id !== "skip",
  );
  if (!me || amounts.length === 0 || others.length > 0) return null;
  if (amounts.some((amount) => !Number.isInteger(amount) || amount < 1)) return null;
  const candidateIds = me.donCostArea
    .filter((d) => d.state === "ACTIVE" && !d.attachedTo)
    .map((d) => d.instanceId);
  if (candidateIds.length === 0) return null;
  const offered = new Set(amounts);
  return {
    kind: "rest-count",
    candidateIds,
    countMin: Math.min(...amounts),
    countMax: Math.min(Math.max(...amounts), candidateIds.length),
    // OPT-1080: Skip also declines an optional effect this pick opened.
    skippable: !!(prompt.confirmOrSkip || prompt.skipDeclinesEffect),
    headline: "Rest any number of your DON!!",
    helper: "Select any number from your active DON!! cards",
    resolveChoice: (selectedIds) =>
      offered.has(selectedIds.length) ? `${DON_REST_PREFIX}${selectedIds.length}` : null,
  };
}

/** The on-board DON!! pick a prompt is answered with, if any. `me` is the
 * responding player's own state (DON!! prompts only ask about own DON!!). */
export function donPickSpec(
  prompt: PromptOptions | null | undefined,
  me: PlayerState | null,
): DonPickSpec | null {
  if (!prompt || prompt.promptType !== "PLAYER_CHOICE") return null;
  if (prompt.source === "PREGAME") return null;
  if (prompt.donIdentityReturn) return identityReturnSpec(prompt);
  if (prompt.donReturn) return fieldReturnSpec(prompt, me);
  return restCountSpec(prompt, me);
}

export interface DonPickModel {
  byId: Map<string, TargetCardSelectionState>;
  selectedIds: string[];
  selectedCount: number;
  choiceId: string | null;
  canConfirm: boolean;
}

/** Selection states for every candidate DON!!, in the shape the board's
 * on-board picks already draw (eligible, selected, disabled). */
export function buildDonPickModel(
  spec: DonPickSpec,
  selected: ReadonlySet<string>,
): DonPickModel {
  const selectedIds = spec.candidateIds.filter((id) => selected.has(id));
  const full = selectedIds.length >= spec.countMax;
  const byId = new Map<string, TargetCardSelectionState>();
  for (const id of spec.candidateIds) {
    const isSelected = selected.has(id);
    const disabledReason = !isSelected && full ? "Selection limit reached" : null;
    byId.set(id, {
      selected: isSelected,
      eligible: !isSelected && !disabledReason,
      disabledReason,
      offered: true,
    });
  }
  const inRange =
    selectedIds.length >= Math.max(1, spec.countMin) &&
    selectedIds.length <= spec.countMax;
  const choiceId = inRange ? spec.resolveChoice(selectedIds) : null;
  return {
    byId,
    selectedIds,
    selectedCount: selectedIds.length,
    choiceId,
    canConfirm: choiceId !== null,
  };
}

/** Stable identity of a DON!! pick, so a new prompt never inherits staged
 * DON!! from the last one. */
export function donPickKey(prompt: PlayerChoicePrompt, spec: DonPickSpec): string {
  return JSON.stringify({
    kind: spec.kind,
    candidates: spec.candidateIds,
    choices: prompt.choices.map((choice) => choice.id),
    effectDescription: prompt.effectDescription,
  });
}
