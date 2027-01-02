# OPTCG Simulator — Undo Spec

_Created 2027-01-02 for [OPT-1179](https://linear.app/optcg-sim/issue/OPT-1179). Cory's feedback: "all actions need to be undoable". Cory's decision: build two undo modes and let players pick one in the lobby options. Nothing here is built yet; §9 says what the code does now._

This is the target design for undo in games: what can be undone, how far back, when the opponent has to agree, and how the setting reaches the game. It describes the rules; layout and copy follow [Prompt Spec](./PROMPT-SPEC.md) and [Board Layout Spec](./BOARD-LAYOUT-SPEC.md).

Every rule here is decided. Cory chose the two modes on 2027-01-02 and, the same day, confirmed the proposed defaults along with the placement (§6) and animation rules (§6.1).

## 1. Terms

- **Step.** One action a player sent that the engine accepted: a play, a DON!! give, an activation, a phase change, an attack, a block, a counter, a Trigger choice, or a prompt answer (target, order, yes/no, Skip, Pass). UNDO, CONCEDE and chat are not steps.
- **Actor.** The player who sent the step.
- **Undo.** Restores the game to exactly how it was before the latest step, including RNG state, so redoing a shuffle or a random pick gives the same result.
- **Line.** A step after which undoing becomes a question for the opponent (§3).

## 2. The two modes

Decided by Cory, 2027-01-02.

| Mode | Lobby label | What it does |
|---|---|---|
| `UNLIMITED` | Unlimited undo | Any step undoes with no checks and no opponent approval, as far back as the game goes. |
| `ASK_AFTER_REVEAL` | Undo until a reveal | Undo your own steps freely until a line (§3). Undoing across a line sends the opponent an undo request they accept or decline (§5). |

- Unlimited lets a player see a drawn or revealed card and then take the step back. That is accepted in this mode: players choose it knowingly.
- Sandbox and solo (`SOLITAIRE`) games always use Unlimited, with no setting shown. Against the computer (`PVCOMPUTER`), Unlimited too, and the computer never needs to be asked.

## 3. Lines (Undo until a reveal)

A step is a line when it does any of these. The engine marks it when the step is recorded, using the step's events and who acted.

1. **Hidden information was shown to anyone**, either player included. Events: `CARD_DRAWN`, `DECK_TOP_LOOKED`, `CARDS_REVEALED`, `CARD_ADDED_TO_HAND_FROM_LIFE`, `LIFE_CARD_TURNED_FACE_UP`, `LIFE_SCRIED`, `TRIGGER_ACTIVATED`, a reveal in a search, and any hidden-zone pick (deck, Life, face-down, opponent's hand) shown in the center of the board. A shuffle on its own is not a line: undo restores the RNG, so nothing new is learned.
2. **The opponent was asked something.** The step left a prompt for the other player: the Block Step after an attack, the Counter Step, an opponent choice inside your effect.
3. **The opponent acted.** Any step whose actor is the other player.
4. **The turn changed.** `TURN_STARTED`.

Rules:

- A step before the latest line undoes freely. To go back past the line itself needs the opponent's OK.
- Declaring an attack is a line in this mode (rule 2: the opponent is asked to block). So an attack can be taken back freely only in Unlimited.
- The undo button says which case applies (§6), so a player is never surprised by a request.

## 4. What undoes, and how far

- Every step is its own undo. Each prompt answer (a target, a top-5 order, a yes/no, a Skip) undoes on its own and brings the same prompt back, with the staged picks cleared. Undoing again goes back to before the play or activation.
- In Undo until a reveal, free undo reaches back through the current turn up to the latest line; earlier turns only by requests the opponent accepts (the turn change is itself a line). In Unlimited, undo reaches as far back as storage allows (§8.4), earlier turns included.
- Who may press Undo: in Unlimited, the actor of the latest step, so each player undoes their own steps and an opponent's step is theirs to take back. In Undo until a reveal, the active player may also request going back past the opponent's steps (§5).
- Mulligan and the pregame roll cannot be undone in either mode.
- A finished game cannot be undone (the result is written to the database on game over).
- A concede cannot be undone.

## 5. Undo request (Undo until a reveal)

- The requester presses Undo on a step behind a line. The game pauses for both players, like the away pause.
- The opponent sees a small interruption dialog ([Prompt Spec](./PROMPT-SPEC.md) §2): "{Name} wants to undo: {step}". Buttons: Accept, Decline.
- Accept restores the state before that step. Decline closes the request with no penalty; the game resumes where it was. A player can ask again.
- A request goes back one step at a time. To go back several lines, ask again for each one.
- While a request waits, neither player can act except Concede. The requester can withdraw it with `UNDO_REQUEST_CANCEL` (§8.5).
- No timeout: the opponent answers or the away timer applies as usual.
- The request never shows the opponent anything hidden. The step label follows the event log's rules for what each side may see.

## 6. On the board

- The Undo button moves to the top bar, beside the game menu (settings) in `board-navbar.tsx`. It is no longer in the turn controls at the board's right edge (`turn-controls.tsx`). (Cory, 2027-01-02)
- It shows whenever the player may undo or ask:
  - **Undo** when the latest step undoes freely.
  - **Ask to undo** when it crosses a line, with a tooltip naming why ("The opponent was asked to block").
- Hidden when there is nothing the player may undo.
- Both players see an event log line for every undo: "Undid: {step}". An accepted request adds "{Name} accepted the undo"; a declined one, "{Name} declined the undo".
- Spectators see the restored board and the log lines, never the request dialog.

### 6.1 Animation on undo (Cory, 2027-01-02)

- **Zone moves play.** Every card that changes zone or position because of an undo moves there with the normal card motion: the shared flip and arc flights, DON!! as one continuous card (no fades or stand-ins). A played Character flies back to the hand, a given DON!! slides back to the cost area, a rested card stands up.
- **Battle and effect flourishes don't play in reverse.** No attack arrow, strike or slash, hit burst, K.O. effect, damage pulse, ripple, Trigger flourish or victory effect runs for an undo. An attack that gets undone simply removes its arrow and board marks.
- **No event beats.** The client must not replay the restored state's event log through the event timeline (`event-timeline.ts`). It treats the restored state as one snapshot and animates only the zone and position differences.
- A card that moves from a hidden zone back to another hidden zone (deck to deck, for example) is not shown.

## 7. Lobby setting

- A new pregame setting, "Undo", beside the turn-order setting in `pregame-settings.tsx`, with the two modes in §2 and their one-line summaries.
- Default for new lobbies: Undo until a reveal. The host picks it; the guest sees it before readying up and it locks with the other pregame settings.
- Storage: a new `Lobby.undoMode` column (enum `UndoMode`), copied into the game session when the game starts, like `pregameMode`. **This is a database migration, so its PR waits for Cory's OK.**
- The game keeps the mode for its whole length; changing the lobby later does not change a running game.

## 8. Engine and worker changes

Undo is already a full-state snapshot restore, so any depth works. The work is bookkeeping, storage and the request flow.

1. **History.** A session-layer journal (`workers/game/src/session/undo-journal.ts`, `undo-controller.ts`) records the state before every step (§1) with its actor, step label and line reason. The coordinator and the engine are unchanged, so LEGACY games and the pinned corpora keep the old one-step undo.
2. **Line marking.** `undoLineReason` reads the step's new events (by timestamp), the pending prompt's responder and the battle step (§3).
3. **Rewind to prompts.** After an undo the session re-sends any pending prompt of the restored state.
4. **Storage.** The journal index is `session:undo-journal`; each snapshot is its own key, `session:undo-snapshot:<n>`, written through the persisted-state codec with its event log compacted. At most 60 steps are kept; the oldest drop off and the button stops there.
5. **Wire.** Actions `UNDO`, `UNDO_REQUEST`, `UNDO_REQUEST_CANCEL` and `UNDO_RESPONSE { accept }`. Every `game:state` and `game:update` carries the recipient's `undo: UndoView` (`mode`, `kind: "free" | "ask" | "none"`, `reason`, `stepLabel`, `request`), alongside `canUndo`, which stays on the wire. A pending request travels in `undo.request`, so a reconnecting player gets it too; there are no separate request messages.
   - **Compatibility.** A client names `caps=undo-request` in its socket URL. The worker offers "Ask to undo" only when both players' clients have, and withdraws a pending request if a player reconnects with an older client. Otherwise "Undo until a reveal" still gives free undo up to the latest line, so no player is ever sent a request their client can't answer.
   - **Undo event.** The restored state gets one `UNDO_APPLIED` event (`stepLabel`, `via`, `moves`) or, for a decline, `UNDO_DECLINED`. Each move names the card on both sides of the undo (a card that changed zone has a new instance id). The event filter hides the ends a recipient cannot see: any deck but the recipient's own, face-down Life, the opponent's hand. The clock and id counters never run backwards on an undo, so the event sorts after everything the clients have seen; the random streams do come back.
6. **Mode.** `undoMode` (`UNLIMITED` or `ASK_AFTER_REVEAL`) is an optional field of the game-start payload. Solo and computer games always use Unlimited. A PvP game started without it, and every game started before this shipped, keeps today's one-step undo (`LEGACY`).
7. **Sandbox.** The sandbox session providers currently send `canUndo: false`. They get Unlimited undo through the same coordinator.
8. **Pinned corpora.** History is session state, not `GameState`, so the pinned writer corpora should not change. Check before regenerating anything.

## 9. Today on main (218387d)

- One snapshot, `UNDO_HISTORY_LIMIT = 1` in `workers/game/src/session/history.ts`.
- Only `PLAY_CARD`, `ATTACH_DON`, `ACTIVATE_EFFECT` and `ADVANCE_PHASE` record a snapshot (`UNDOABLE_ACTIONS` in `workers/game/src/session/coordinator.ts`), and history is cleared when a prompt, an effect stack or a battle follows.
- The active player undoes with no opponent approval.
- Nothing checks for reveals: a promptless draw (for example an On Play "draw 1") can be seen and undone.
- The sandbox has no undo.
- Prompt Reset and Back (Prompt Spec §4) undo staged picks before Confirm. They are unchanged by this spec.
