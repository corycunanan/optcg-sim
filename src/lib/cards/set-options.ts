/** A set as the search bar's picker lists it. */
export interface SetOption {
  setLabel: string;
  setName: string;
}

/** Main boosters first, promo and anything unknown last. */
const PREFIX_ORDER = ["OP", "EB", "PRB", "ST"];

function sortKey(label: string) {
  const [, prefix = "", number = "0"] = /^([A-Z]+)-?(\d+)?/i.exec(label) ?? [];
  const rank = PREFIX_ORDER.indexOf(prefix.toUpperCase());
  return {
    rank: rank === -1 ? PREFIX_ORDER.length : rank,
    number: Number(number),
  };
}

/** Picked sets first, then OP, EB, PRB and ST, each newest first. */
export function orderSets<T extends SetOption>(
  sets: readonly T[],
  picked: readonly string[] = []
): T[] {
  const isPicked = new Set(picked);
  return [...sets].sort((a, b) => {
    const pickedFirst =
      Number(isPicked.has(b.setLabel)) - Number(isPicked.has(a.setLabel));
    const keyA = sortKey(a.setLabel);
    const keyB = sortKey(b.setLabel);
    return (
      pickedFirst ||
      keyA.rank - keyB.rank ||
      keyB.number - keyA.number ||
      a.setLabel.localeCompare(b.setLabel)
    );
  });
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[-\s]/g, "");
}

/**
 * Sets whose label or name contains the text, ignoring case, dashes and
 * spaces. A label also matches without its leading zero, so "op1" finds OP-01
 * as well as OP-10 to OP-19.
 */
export function filterSets<T extends SetOption>(
  sets: readonly T[],
  text: string
): T[] {
  const query = normalize(text);
  if (!query) return [...sets];
  return sets.filter(({ setLabel, setName }) => {
    const label = normalize(setLabel);
    return [
      label,
      label.replace(/([a-z])0+(?=\d)/g, "$1"),
      normalize(setName),
    ].some((candidate) => candidate.includes(query));
  });
}

/** What the picker's button says. No sets and every set mean the same. */
export function describeSets(
  sets: readonly SetOption[],
  picked: readonly string[]
): string {
  if (picked.length === 0 || sets.every((s) => picked.includes(s.setLabel))) {
    return "All sets";
  }
  return picked.length === 1 ? picked[0] : `${picked.length} sets`;
}
