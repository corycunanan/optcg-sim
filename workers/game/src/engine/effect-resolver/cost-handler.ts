/**
 * Stable cost-resolver facade.
 *
 * Dependency direction is one-way: this facade re-exports focused modules;
 * cost submodules never import the facade.
 */
export { payCosts } from "./cost/payment.js";
export { costNeedsPlayerSelection, costOpensWithPick, isCostPayable } from "./cost/payability.js";
export { isCostSequencePayable } from "./cost/feasibility.js";
export { computeCostTargets, getCostCards, resolveAmount } from "./cost/targets.js";
export {
  blockShufflesDeck,
  buildTrashToDeckArrangePrompt,
  deriveBranchLabel,
  getCostCtaLabel,
  getCostLabel,
  promptTypeToPhase,
  withSkipDeclinesEffect,
} from "./cost/prompts.js";
export { applyCostSelection } from "./cost/resume.js";
export type { AppliedCostSelection } from "./cost/resume.js";
export { payCostsWithSelection } from "./cost/orchestrator.js";
