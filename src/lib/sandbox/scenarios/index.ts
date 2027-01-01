// Sandbox scenario manifest. Scenarios are appended here; the hub
// (`/sandbox`) and the player route (`/sandbox/[scenarioId]`) both read this
// array. Adding a scenario is a one-line registration here plus a new file
// under `scenarios/<category>/`.

import type { Scenario } from "./types";
import { attackNoBlockerScenario } from "./combat/attack-no-blocker";
import { blockerInterceptsScenario } from "./combat/blocker-intercepts";
import { counterFromHandScenario } from "./combat/counter-from-hand";
import { doubleAttackVsLifeScenario } from "./combat/double-attack-vs-life";
import { rushAttackScenario } from "./combat/rush-attack";
import { drawOneScenario } from "./draws/draw-1";
import { drawTwoScenario } from "./draws/draw-2";
import { drawTwoOneUpdateScenario } from "./draws/draw-2-one-update";
import { lookTopFiveScenario, opponentLookTopFiveScenario } from "./draws/look-top-5";
import { actionRejectedScenario } from "./effects/action-rejected";
import { activateMainMenuScenario } from "./effects/activate-main-menu";
import {
  publicRevealSpotlightScenario,
  waitingRevealSpotlightScenario,
} from "./effects/public-reveal-spotlight";
import { peekTopThreeScenario } from "./draws/peek-top-3";
import { searchThenShuffleScenario } from "./draws/search-then-shuffle";
import { characterKoedByDamageScenario } from "./ko/character-koed-by-damage";
import { characterKoedByEffectScenario } from "./ko/character-koed-by-effect";
import { lifeToHandScenario } from "./life/life-to-hand";
import { lifeToTrashScenario } from "./life/life-to-trash";
import { addToLifeScenario } from "./life/add-to-life";
import { lifeTurnFaceUpScenario } from "./life/life-turn-face-up";
import { millTopThreeScenario } from "./movement/mill-top-3";
import { bounceToOpponentHandScenario } from "./movement/bounce-to-opponent-hand";
import { attachOneDonScenario } from "./movement/attach-1-don";
import { attachThreeDonStaggeredScenario } from "./movement/attach-3-don-staggered";
import { opponentPlayCharacterScenario } from "./movement/opponent-play-character";
import { opponentPlayThenDrawScenario } from "./movement/opponent-play-then-draw";
import { playCharacterSummonScenario } from "./movement/play-character-summon";
import {
  redistributeDonDragScenario,
  redistributeDonScenario,
} from "./movement/redistribute-don";
import { refreshPhaseWaveScenario } from "./movement/refresh-phase-wave";
import { donPhaseFromDonDeckScenario } from "./movement/don-phase-from-don-deck";
import { donReturnToDonDeckScenario } from "./movement/don-return-to-don-deck";
import { givenDonLayoutScenario } from "./movement/given-don-layout";
import { boardPowerMarksScenario } from "./effects/board-power-marks";
import { giveDonDragScenario } from "./prompts/give-don-drag";
import { playCharacterRestedScenario } from "./playground/play-character-rested";
import { playCharacterScenario } from "./playground/play-character";
import { defendAttackScenario } from "./playground/defend-attack";
import {
  attackBlockedPlaygroundScenario,
  attackPlaygroundScenario,
} from "./playground/attack-playground";
import { playCharacterFullAreaScenario } from "./playground/play-character-full-area";
import { playEventTransformScenario } from "./playground/play-event-transform";
import { arrangeTopFourScenario } from "./prompts/arrange-top-4";
import { donIdentityFixedScenario, donIdentityVariableScenario, donIdentityLongLabelsScenario, donIdentityDuplicateHostsScenario, donIdentityDuplicateFallbackScenario } from "./prompts/don-identity-return";
import { optionalEffectScenario } from "./prompts/optional-effect";
import {
  waitingLifeTriggerScenario,
  waitingOpponentEffectScenario,
} from "./prompts/waiting-prompt";
import { playerChoiceThreeOptionsScenario } from "./prompts/player-choice-3-options";
import { revealTriggerScenario } from "./prompts/reveal-trigger";
import {
  playerChoiceNumberScenario,
  playerChoiceTopBottomScenario,
} from "./prompts/player-choice-buttons";
import {
  playerChoiceChooseCostScenario,
  playerChoiceChooseOneScenario,
} from "./prompts/player-choice-options";
import { activateEffectRowScenario } from "./prompts/activate-effect-row";
import {
  mulliganFirstScenario,
  mulliganSecondScenario,
} from "./prompts/mulligan";
import {
  selectTargetScenario,
  selectTargetTotalScenario,
} from "./prompts/select-target";
import {
  deckSearchGridScenario,
  handOrTrashPickScenario,
  deckAndTrashPickScenario,
  blindHandPickScenario,
  lookTopFivePickScenario,
  trashGridPickScenario,
  trashPickScenario,
} from "./prompts/hidden-zone-picks";

export const scenarios: Scenario[] = [
  playCharacterScenario,
  playCharacterRestedScenario,
  defendAttackScenario,
  attackPlaygroundScenario,
  attackBlockedPlaygroundScenario,
  playCharacterFullAreaScenario,
  playEventTransformScenario,
  drawOneScenario,
  drawTwoScenario,
  drawTwoOneUpdateScenario,
  peekTopThreeScenario,
  lookTopFiveScenario,
  opponentLookTopFiveScenario,
  searchThenShuffleScenario,
  playCharacterSummonScenario,
  opponentPlayCharacterScenario,
  opponentPlayThenDrawScenario,
  attachOneDonScenario,
  attachThreeDonStaggeredScenario,
  refreshPhaseWaveScenario,
  redistributeDonScenario,
  redistributeDonDragScenario,
  donPhaseFromDonDeckScenario,
  donReturnToDonDeckScenario,
  givenDonLayoutScenario,
  attackNoBlockerScenario,
  blockerInterceptsScenario,
  counterFromHandScenario,
  doubleAttackVsLifeScenario,
  rushAttackScenario,
  characterKoedByDamageScenario,
  characterKoedByEffectScenario,
  lifeToHandScenario,
  lifeToTrashScenario,
  addToLifeScenario,
  lifeTurnFaceUpScenario,
  millTopThreeScenario,
  bounceToOpponentHandScenario,
  actionRejectedScenario,
  activateMainMenuScenario,
  publicRevealSpotlightScenario,
  boardPowerMarksScenario,
  waitingRevealSpotlightScenario,
  selectTargetScenario,
  lookTopFivePickScenario,
  trashPickScenario,
  trashGridPickScenario,
  deckSearchGridScenario,
  handOrTrashPickScenario,
  deckAndTrashPickScenario,
  selectTargetTotalScenario,
  giveDonDragScenario,
  blindHandPickScenario,
  arrangeTopFourScenario,
  playerChoiceThreeOptionsScenario,
  playerChoiceTopBottomScenario,
  playerChoiceNumberScenario,
  playerChoiceChooseOneScenario,
  mulliganFirstScenario,
  mulliganSecondScenario,
  playerChoiceChooseCostScenario,
  activateEffectRowScenario,
  donIdentityFixedScenario,
  donIdentityVariableScenario,
  donIdentityLongLabelsScenario,
  donIdentityDuplicateHostsScenario,
  donIdentityDuplicateFallbackScenario,
  optionalEffectScenario,
  waitingOpponentEffectScenario,
  waitingLifeTriggerScenario,
  revealTriggerScenario,
];

export type {
  ExpectedResponse,
  PartialGameState,
  PartialPlayerState,
  Scenario,
  ScenarioCategory,
  ScenarioMode,
  ScenarioStep,
} from "./types";

export {
  makeCard,
  makeDonStack,
  makeLifeStack,
  playerSlot,
  type MakeCardInput,
  type MakeDonStackInput,
  type MakeLifeStackInput,
  type PlayerSlotInput,
} from "./helpers";
