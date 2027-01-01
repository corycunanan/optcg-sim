# OPTCG Simulator — Prompt Spec

_Created 2026-12-06. Decisions by Cory, 2026-11-29 to 2026-12-06. Last checked against the design threads 2026-12-06. The [consolidated mock](https://claude.ai/artifact/JjY8PFaDf4ztn5ccTM9Hnc) of every prompt was approved by Cory on 2026-12-06._

This is the single source of truth for every prompt a player answers during a game: effect targets, costs, choices, Life Triggers, the Block Step, the Counter Step and DON!! picks. It describes the **target design**. Most of it is not built yet; "Today on main" at the end says what the code does now.

Where another document disagrees with this one, this one wins. See "What this replaces".

## 1. Principles

1. **One place for prompts.** Every prompt is answered through the effect modal at the top center of the board. The left side of the screen holds no prompts: it has the event log with chat and the buff and debuff diamonds ([Board Layout Spec](./BOARD-LAYOUT-SPEC.md)). There is no left prompt panel. The only centered dialogs are the two interruption dialogs (§2).
2. **Cards are picked where they sit.** Cards in a visible zone (Leader, Characters, Stage, DON!!, own hand) are picked on the board. Cards in a hidden zone (deck, Life, trash, the opponent's hand) are laid out in the board center for the pick. The modal never contains the cards being picked.
3. **Nothing is spent by accident.** See the commit rule (§3).
4. **Nothing is leaked.** A prompt, a skip or a waiting view never tells the other player something the rules keep secret (§10).
5. **Nothing is reachable by hover alone.** Every tooltip also opens on keyboard focus and on press-and-hold (touch).
6. **The engine decides, the client shows.** Legal targets, previews of power and battle outcomes come from the engine. The client never computes them.

## 2. The modal shell

- **Frame.** All sizes in this document and in new design work use the board's 1920 × 1080 design frame (`ScaledBoard`). The modal is part of the scaled board, so it scales with it and follows the inside-board floor: `text-base` (16px) for labels, `text-lg` (18px) for body text, `ring-4` focus (`BRANDING-GUIDELINES.md` §13).
- **Position and size** (settled in the [consolidated mock](https://claude.ai/artifact/JjY8PFaDf4ztn5ccTM9Hnc), Cory, 2026-12-06). Top center, centered on the field, where the opponent's hand strip sits; the strip is hidden while a prompt is open. The top is at board y 88, just under the navbar. The width is a fixed 860 board px in every state. Values here are board px in the 1920 frame.
- **Compact at rest.** The modal shows the source line, the headline and the helper line, with the source card art at 52 × 73, an 8 px gap between the source line and the headline, and an 8 px gap between the headline (or the effect text, when it is open) and the helper line. The full effect text opens on hover or focus; a small info icon after the source line hints at it. Opening the text makes the modal taller, never wider. The waiting view (§10) follows the same rule.
- **Overlap.** Most prompts end at or just into the top of the opponent's back row. Two-line headlines and number rows overlap it slightly, and the opened effect text overlaps it more. The Hide button is the answer to that; the modal does not move or shrink by itself.
- **Canvas values.** The older design canvases were drawn on a 1440-wide frame and are visual reference only. The sizes above replace them.
- **Turn readouts.** There is no top banner and no middle strip. At mid height on the left edge: a badge naming whose turn it is (green for you, yellow for the opponent), then the turn number. At mid height on the right edge, between the two match stat columns: the phase name above the End phase button, which shows only in your Main Phase (Cory, 2026-12-31; replaces the OPT-1070 turn bar). A faint vignette tints the half of the board whose turn it is, green for yours and yellow for the opponent's.
- **Opponent's hand count.** The hand strip is hidden while the modal is open; the count stays readable in the match stats corner ([Board Layout Spec](./BOARD-LAYOUT-SPEC.md) §8).

**Reset.** On prompts that stage a selection, the Reset button (§4) sits under the Hide button, outside the modal, with a reset icon. Both follow the modal's right edge, 12 px out: Hide at board y 88, level with the modal's top, and Reset at y 136.

**Interruption dialog.** A small dialog in the center of the board that asks the player to confirm a drop they just made, with one question and Confirm + Back. It is used in exactly two places: a Counter dropped on a card that is not being attacked (§7.3) and a card dropped onto a Character when the Character area is full (§6.7). The dropped card hovers over its target until the player answers.

Layout, left to right:

| Slot | Content |
|---|---|
| Source card | A preview of the card whose effect is asking. Omitted on "Activate an effect?" prompts and prompts with no source card. |
| Eyebrow | Card name (underlined, opens the card tooltip) · card ID · origin label (§5). |
| Headline | One line, sentence case, imperative: what the player is choosing. |
| Effect text | The full text of the effect, muted, with keyword chips. Hidden at rest; shown on hover or focus. |
| Battle line | Battle prompts only (§7). |
| Helper line | Card picks only: "Select {count} from {zone}". |
| Buttons | One row at the right, 72 px from the text. Confirm or Activate is rightmost, with Skip, Pass, Back or "Add to hand" to its left (§4). They fill the compact modal's height (73 px, or the text height when the headline wraps) and keep that height, top-aligned, when the effect text opens. |

**Hide.** Every modal has a Hide button ("Look at board") to its right, outside the modal itself. It shrinks the modal to its headline only and hides anything the prompt laid over the board center (fan, grid, option cards, effect row), so the board can be read. Pressing it again brings everything back; nothing is committed or lost. It works by mouse, keyboard and touch. This replaces the hold-to-peek control (Cory, 2026-12-06).

## 3. The commit rule

> A single click commits only when nothing is spent and nothing leaves a zone. Anything that pays a cost is staged first and committed with Confirm. A drag onto a target commits on drop.

This replaces "every pick needs a Confirm" and "paid costs always keep a Confirm".

| Interaction | Commits on |
|---|---|
| Card pick (targets, costs, hidden-zone picks) | Confirm |
| DON!! picks of every kind | Confirm |
| "Choose a cost to pay" | Select an option, then Confirm |
| "Activate an effect?" where the effect has a cost | Select, then Confirm |
| "Activate an effect?" where the effect has no cost | Click |
| Choose one between effects | Click |
| Top or Bottom, Active or Rested, number buttons | Click |
| Life Trigger: Activate or Add to hand | Click |
| Counter card dragged to a target | Drop (§7) |
| A single DON!! dragged to a target | Drop (§8) |
| Counter card by click path | Confirm (Enter is its shortcut) |

## 4. Buttons

Each word has one meaning. **Cancel is not used.**

| Button | Meaning |
|---|---|
| **Confirm** | Commit the staged selection. Disabled until the selection is legal. Needs at least one card. |
| **Activate** | Use an optional effect that has nothing to pick. |
| **Skip** | Decline an optional effect or cost, or choose nothing on an "up to N" pick. |
| **Pass** | End a battle step: no block, or done countering. |
| **Reset** | Clear a staged selection. It is not inside the modal: it sits outside it, directly under the Hide button, and carries a reset icon (Cory, 2026-12-06). |
| **Back** | Return to the previous step of a multi-step prompt. |

- A mandatory pick with an exact count shows Confirm only.
- Every "up to N" pick shows Skip beside Confirm (rule 4-8-1 allows 0). Confirm with nothing selected is never possible.
- Skip on an optional effect must not use up its [Once Per Turn] (rule 10-2-13).

## 5. Copy

The copy tables for every prompt segment are in [Effect modal copy: every prompt](https://claude.ai/artifact/V5aaaUfwmZacHUC3hrZbsX). These rules govern them; where its tables still say Cancel, read the button rules above.

- **Origin label.** "Leader effect", "Character effect", "Stage effect", "Event effect", "Trigger effect"; never "Your effect". A cost step adds "· Cost" in gold. The opponent's card reads "Opponent's Leader effect" in red. Prompts with no source card use "Battle" (Block and Counter Steps).
- **Headline.** Under about 60 characters. Count is "a" (at most 1), "2" (exactly 2) or "up to 2". Filters keep the card's own words. The owner is left to the helper line.
- **Helper line.** "Select 1 from your hand", "Select up to 1 from your opponent's Characters", "Select up to 1 from the top 5 of your deck". Two zones: "Select 1 from your hand or trash". Never shown on option, yes/no or waiting prompts.
- **Wording.** "K.O.", not "KO". No "N chosen" status lines and no filler sentences.
- **Power.** Changed power shows the resulting value with a green ▲ (raised) or a red ▼ (lowered), with thousands separators: "▲ 10,000". Never "+5000" or "base → new".

## 6. Prompt types

### 6.1 Card picks on the board

- **Eligible** (cards on the field): lift, no ring (Cory, 2026-12-08: the dim on the rest marks them). **Not eligible:** about 32% opacity, desaturated. **Selected:** green ring and check badge.
- **Battle rings:** the attacker and the battle target wear a red ring. A Blocker that takes the attack wears an orange ring instead, and the redirect sweep is orange (Cory, 2026-12-08).
- The pick is shown by the board highlight only; the modal has no selected-card slot.
- Hand cards are picked in the hand, not in a dialog. Cards that can be picked stay at their normal height and full brightness with no ring; cards that cannot are dimmed and desaturated; a hand card rises only when it is selected. While the pick is open, pickable cards move to the front of the hand and the dimmed ones follow, in this player's view only: the hand's real order is unchanged and the opponent sees no movement (Cory, 2026-12-08). This holds for every hand pick: costs and hand-or-trash picks.

### 6.2 Picks from a hidden zone

- **Up to 7 cards:** the look-at-top-N fan in the board center (`DeckLookFan`), each card with an eligibility label under it ("Straw Hat Crew", "Not Straw Hat Crew").
- **More than 7 cards** (a large trash, the whole deck): a scrolling grid in the board center, 8 per row, with filter chips for card type and a count of eligible cards. A trash grid is newest first; a deck grid is sorted by card type, then cost. Cards that can be picked come first and dimmed cards go to the bottom, each group in that order (Cory, 2026-12-08).
- **Fan and grid cards** all sit at one height. Cards that can be picked carry no ring: the dim on the others marks them. A selected card shows the green ring and check (Cory, 2026-12-08). Cards that cannot be picked land bright, then dim after about 180ms.
- Cards being looked at or revealed fly to the board center as one continuous card (OPT-1056) and fly on to where they end up after Confirm. The modal keeps the headline and buttons; it never holds the cards.
- **Order steps** (rest of a look, Life reorder): drag to order in the fan. Helper slot reads "Drag to set the order. The left card ends up on top."
- **The opponent's hand:** face-down cards in the fan, one per card, rows of at most 7, order shuffled by the server.
- Skip shows on a hidden-zone pick when the pick is "up to N", or when it needs information from an unrevealed card (rule 8-4-4-2: searching a deck for a card of a type, for example). A blind pick of an exact number, such as choosing face-down cards from the opponent's hand, is mandatory (rule 8-4-4-1) and shows Confirm only.

### 6.3 Picks across two zones

Visible zones are picked on the board while the hidden zone opens in the fan or grid at the same time. One helper line names both zones. Approved from the [two-zone pick mock](https://claude.ai/artifact/HzhWswE1M9kjUd9XWF2Vs5) (Cory, 2026-12-06):

- **Two hidden zones** (deck and trash, as in OP18-117): one grid with a tab per zone ("Deck", "Trash"). Each tab shows a green count of the picks made in that zone.
- **Sort order:** a deck grid is sorted by card type, then cost, never in deck order. A trash grid stays newest first (§6.2).
- **"Up to N" is one limit shared across the zones.** Picking past the limit drops the earliest pick.
- **Unique-name picks:** a card that shares a name with a current pick dims and is labelled "Same name".
- **An Event that opens the pick** waits in the modal's source-card slot while it resolves, then goes to the trash.
- **Hand plus a hidden zone** (hand or trash): the hand stays where it is while the trash opens in the fan or grid with eligibility labels. Hand cards follow §6.1, including when the fan or grid is open. Picking in one zone drops a pick in the other when the limit is 1.
- **Motion:** a pick on the tab that is not showing flies from that zone's pile. Picked cards land in pick order, and a searched deck shuffles afterwards.

### 6.4 Costs

- A cost with nothing to pick (rest this card, DON!! ×N rested, trash this card) is paid when the player activates the effect and gets no step of its own.
- A cost with a pick uses the origin label with "· Cost" and Confirm with the exact count.
- **Optional effect whose first cost is a pick:** one step, the cost pick itself, with Confirm and Skip. Skip declines the effect (rule 8-3-1-4). There is no separate "use this effect?" step. _Engine change._
- **OP17-038** ("rest 4 of your cards"): one on-board pick of 4 from field cards and DON!! cards, not five options. _Engine change._

### 6.5 "Activate an effect?"

- **One optional effect:** the standard modal with the source card, the full effect text, and Activate + Skip. If the effect has a cost pick, §6.4 applies instead.
- **Two or more effects from one event:** a row of tiles in the board center. The eyebrow names the event ("[Name] was played", "Your opponent attacked"; table in the copy doc) and the modal drops the source card preview.
  - **One tile per card** (Cory, 2026-12-06; replaces the earlier one tile per effect). A card that fired one effect behaves as below. When a card fired more than one effect, clicking its tile pins its tooltip open and the player clicks the effect line they want; fired effects are white and the card's other effects are disabled grey. Two copies of a card are two tiles.
  - **Required effects** carry a "Required" tag. Skip appears only once every required effect has resolved. The player may order required and optional effects freely.
  - **A source that has left the field** ([On K.O.] in the trash, a Life card) shows its art with a zone badge above the card, never laid over the art: "In trash", not "From trash" (Cory, 2026-12-06).
  - A click activates an effect with no cost. An effect with a cost is selected, then Confirm.
  - After each effect resolves the prompt returns with what is left.
  - Skip declines everything that is left.
  - **Tile size.** Every tile is the source card at one fixed size for 1 to 7 tiles (Leader, 5 Characters, Stage): 150 × 210 on the 1440 canvas (Cory, 2026-12-02), drawn as 190 × 266 in the 1920 frame in the [mock](https://claude.ai/artifact/HsNytHVQCsAtqvbt5bimMd).
  - **Motion.** Each tile is the real card flying out to the row (380ms) and home again (300ms), with no stand-in (Cory, 2026-12-06).
  - **Helper line.** While required effects remain, the line under the headline reads "Activate the required effects first: N left" (Cory, 2026-12-06). This is the one helper line on a prompt that is not a card pick.

### 6.6 Choices that are not cards

| Choice | Presentation | Commit |
|---|---|---|
| Choose one between effects | Large option cards in the board center over a dimmed board: emblem, short title, option text | Click |
| Choose a cost to pay | The same option cards | Select, then Confirm |
| Top or Bottom, Active or Rested | Two buttons in the modal | Click |
| Choose a number | One button per value in the modal, up to 11 values (every current card chooses a cost from 0 to 10). Beyond 11 values, a number input with Confirm (Cory, kept in audit 2, OPT-1122) | Click; number input: Confirm (Enter) |
| Life Trigger | Two buttons: Activate / Add to hand | Click |

An option that cannot be chosen is shown dimmed, with the reason in its tooltip.

### 6.7 Game-rule prompts

- **Full Character area** (rule 3-7-6-1): there is no pick step. The player drags the card from their hand onto the Character they want to replace, and an interruption dialog (§2) confirms that one card: "Trash [Name] to play [Name]?" with Confirm + Back. The dragged card hovers over the Character until answered. Back returns it to the hand; nothing is trashed until Confirm. The other Characters are never offered (Cory, 2026-12-06).
- **Mulligan** (rule 5-2-1-6, Cory, 2026-12-11): the opening hand shows in the §6.2 fan in the board center, behind the scrim, with nothing to select (no rings, no labels). The cards fly off the deck into the fan, flipping face-up in flight. The modal reads "Opening hand" / "Keep this hand?", one plain line explaining the mulligan, and the buttons Mulligan and **Confirm** (keep; Enter confirms). It has **no "Look at board" button**, the one modal without it. Confirm flies the cards into the hand. Mulligan flies them back into the deck (flipping face-down in flight), the deck riffles, and 5 new cards fly into the fan under "Drawing 5 new cards" with no buttons; the new hand is final, so it holds about a second and goes to the hand on its own. A player going second sees the waiting modal "Opponent is deciding on their opening hand" while their hand stays in the deck. Mock: https://claude.ai/artifact/JjrxgjLY38htjd8s14ya94.
- **First or second** stays in the pregame overlay and is out of scope.

## 7. Battle prompts

### 7.1 Order of an attack

1. The attacker rests their card and names the target (rules 7-1-1-1, 7-1-1-2).
2. The attacker's [When Attacking] effects resolve.
3. The defender's [On Your Opponent's Attack] effects resolve.
4. **Block Step.** The defender may activate one [Blocker].
5. Effects worded "when this card is attacked" resolve for the **final** target only. If a Blocker took the attack, the original target's effect does not fire.
6. **Counter Step.**
7. Damage Step.

Rule 7-1-1-3 lists both step 3 and step 5 effects in the Attack Step. Step 5 follows the official OP03-001 FAQ (`docs/FAQs/qa_op03.md`): that effect activates after the defender's [Blocker] and before their Counter. This is a deliberate, FAQ-backed reading (Cory, 2026-12-06; closes OPT-1039).

### 7.2 Block Step

- Origin "Battle". Headline "Block with a [Blocker] Character?". Confirm + Pass.
- The step is skipped, with an "Auto-resolved" log line, when the defender has no [Blocker] that can be used. Blockers are on the field, so this reveals nothing. _Engine change._

### 7.3 Counter Step

There are **no groups**. Each Counter card is played on its own and resolves completely, including any effect it sets off, before the next one (rules 7-1-3-1, 8-6-3).

- **Home state.** Eyebrow "Battle · Counter Step", headline "Play Counter cards or pass", the battle line, and Pass. Confirm sits above Pass and stays disabled until the click path has a card and a target. Usable Counter cards in the hand stay at their normal height with no ring; a card rises only when it is selected (Cory, 2026-12-06; ring removed 2026-12-08). A card the rules don't allow right now (not enough DON!!, `CANNOT_USE_COUNTER`) stays dimmed.
- **Drag.** A Counter card is dragged onto one of the defender's own Leader or Characters (rule 7-1-3-1-1). While a card is dragged the board darkens except the cards it can be dropped on, and the attacked card is ringed brightest. The dragged card carries a tag with the power the target would have ("▲ 10,000"). Dropping on the attacked card plays the Counter at once.
- **Another target.** Dropping on a card that is not being attacked opens an interruption dialog (§2), not a line in the top modal: "Give +2000 to Nami? She is not being attacked." with Confirm + Back. The card hovers over the target until answered (Cory, 2026-12-06; replaces the in-modal question).
- **Counter Events.** Same drag. When the Event's text says "up to 1 of your Leader or Character cards", the card it was dropped on is that target and no second prompt appears. An Event with no target on the defender's side (it affects the opponent's cards) drops anywhere on the defender's field with no confirmation. The Event's cost and any other picks then run in the modal as normal prompts, and the modal returns to the home state when it finishes.
- **Click path.** Select a Counter card, select the target, then Confirm (Enter). Same result as the drag.
- **Reveal motion: reveal on the trash** (Cory, 2026-12-06; [mock](https://claude.ai/artifact/TyXehh6XXbBRAVCVppri8j)). Each Counter card makes one flight from the hand to its owner's trash. It lands on the trash at 1.8× size, holds 600ms so both players can read it, then settles to pile size. The opponent's card first dips and flips face-up in their hand with the shared flip. The target's power updates at the reveal. The card never visits the target or the look-at-top-N center slots.
- **Skipping.** The step is skipped, with an "Auto-resolved" log line, only when the defender has 0 cards in hand (hand size is public). With 1 or more cards it always waits for Pass.
- There is no "Played" row of Counters already used; the trash and the Power modifiers tooltip (§7.4) carry that.
- **Ending.** Pass, or the attacker or target leaves its area (rule 7-1-3-1-3).
- **The attacker** sees "Opponent is choosing Counters", the battle line and each reveal. They never see a selection or a drag in progress.

### 7.4 Battle line and outcome

- One line in the modal's text column: attacker name and power, an arrow, target name and power, then the outcome badge. It is not a separate docked bar. A power that Counters have changed shows only the new value with its ▲ or ▼, here and on the card's power on the board.
- **Outcome badge**, computed by the engine and shown to the defender: "You take 1 damage", "You take 2 damage" ([Double Attack]), "You lose the game" (0 Life), "[Name] is K.O.'d", "No damage". Ties go to the attacker (rule 7-1-4-1). It accounts for replacement effects and battle prohibitions, which is why the client must not compute it.
- **Power modifiers tooltip.** Opens from the target's (or attacker's) name and power in the battle line, for both players. It lists every change to that card's power in this battle by source card ID and value ("OP01-006: +2000"), not only Counters, then "Total: +N". It opens from the battle line only, not from cards on the board.

## 8. DON!!

- **Layout.** Given DON!! are individual cards tucked under their card, perpendicular to it, peeking past its right edge (the opponent's are mirrored). A rested card's DON!! peek below it. Card and DON!! are centered as one group in the slot. They never slide out or spread.
- **Count.** A small "×N" sits at the DON!! edge of the card. It is always visible, not hover-only.
- **Click target.** In a DON!! prompt each peeking DON!! can be clicked. When all of a card's DON!! are equivalent for the prompt, clicking the card itself picks one of them. Targets must be at least 24px on screen at the smallest supported window.
- **Tooltip.** Hovering, focusing or pressing a card's given DON!! shows how many it has.
- **No effect dot.** The engine keeps no per-DON!! effect state, so there is no marker for one.

**Every DON!! prompt uses one click model: click to stage (green ring), Confirm to commit, Reset to clear.** Reset is the button outside the modal (§2); the table lists it for the prompts that have it. Nothing moves before Confirm, and nothing is sent when the prompt opens.

**Drag is the second path** (Cory, 2026-12-06). A player can also drag a single DON!! card, from the cost area or from under a card, onto any target the prompt or the phase allows. A drag moves exactly one DON!! and commits on drop, as in the commit rule (§3). Valid targets light up while the DON!! is held.

| Prompt | Example | Helper | Buttons |
|---|---|---|---|
| Return a set number (DON!! −N, effects) | OP02-085 | Select {N} from your DON!! cards | Confirm, Reset, and Skip when optional |
| Return 1 or more | OP09-065 | Select 1 or more from your DON!! cards | Confirm, Reset, Skip |
| Rest any number | OP13-001 | Select any number from your active DON!! cards | Confirm, Reset, Skip |
| Return given DON!! to the cost area | ST28-004 | Select {N} from your given DON!! cards | Confirm, Reset, Skip |
| Move given DON!!, step 1 | OP07-001 | Select up to {N} from your given DON!! cards | Confirm, Skip |
| Move given DON!!, step 2 | OP07-001 | Select 1 from your Characters | Confirm, Back |
| Give from the cost area | OP15-008 | Select 1 from your rested DON!! cards, then the recipient | Confirm, Skip when optional |

**Motion.**

- A DON!! moves between zones as one continuous card, like any other card. No fade at the destination and no stand-in (Cory, 2026-12-01; OPT-1069).
- Giving a DON!! takes about 350ms in total, with no overshoot, and never blocks the next give. This replaces the 830ms sink, shift and slide-out sequence.
- In step 2 of a move, the Character being chosen shows a preview of the DON!! under it before Confirm.
- A returned DON!! flips face-down and flies into the DON!! deck after Confirm (shared flip and arc, OPT-1054).

## 9. Auto-resolved prompts

- A prompt with only one possible answer resolves on its own and writes an "Auto-resolved" line to the event log naming the action. No toast.
- **Costs are never auto-paid**, even when exactly N of N candidates exist.
- A prompt is skipped only when the reason is public: an empty hand, no Blocker on the field, a public pool with one option. Never because of what a hand, deck or Life card contains.

## 10. What the other player sees

The server sends the waiting player only what this table allows.

| Prompt the opponent is answering | The waiting player sees |
|---|---|
| An effect of a card on the field or a played Event | "Opponent is choosing" with dots, the source card and its effect text, origin "Opponent's … effect". No buttons |
| An effect of my card that makes the opponent choose | The same, with origin "Character effect" (my card) |
| Life Trigger: Activate or Add to hand | A plain "Opponent is deciding". No source card and no "Trigger" label (rule 10-1-5-2: a declined Trigger is added to hand without being revealed) |
| Picks from their hand, deck or Life | The waiting modal only. No faces and no card count: a pick lists only the eligible cards, so its size would reveal how many match (OPT-1117) |
| Counter Step | "Opponent is choosing Counters", the battle line and each reveal |

The waiting modal has a red top border. Selections, drags and staged picks are never shown live; moves play when they resolve.

Spectators see both hands, so a hand pick may list its cards for them, faces hidden. A pick from a deck or Life reaches a spectator with no cards and no counts, for the same reason as the waiting player (OPT-1123).

## 11. Out of scope

- A turn or prompt timer.
- An animation speed setting.
- The board itself: scale, spacing, Life and DON!! deck layout, match stats, buff and debuff diamonds, and the event log with chat. See the [Board Layout Spec](./BOARD-LAYOUT-SPEC.md).
- The pregame overlay.
- The event log's own refresh (no emojis, effect and keyword chips, card names that open the card tooltip). It is still wanted and will get its own ticket.

## 12. Pending

Nothing is pending. The opponent's hand strip stays hidden while a modal is open under the new board layout (Cory, 2026-12-06).

## What this replaces

| Source | Status |
|---|---|
| `docs/design/INTERRUPTION-MODALS.md` | Replaced by this document. Its content described the centered dialog that is still on main; see below |
| `docs/design/INTERACTION-GRAMMAR.md` G-7, G-8 and the prompt rows of its action inventory | This document governs prompts. The grammar still governs gestures, color, motion and the spotlight |
| `/mnt/project-files/effect-modal/effect-modal-spec.md` (project file) | Superseded |
| [Counter Step interaction spec](https://claude.ai/artifact/3eonb2RJ73azX5oAivn86k) | Superseded: groups, the "Plays alone" class and the group action are removed |
| [DON!! cards on the board: implementation spec](https://claude.ai/artifact/WRPvZeUpdZGmDHurbzo3HG) | Layout stands. Return prompts, the count, the effect dot and give timing are superseded by §8 |
| [Effect modal copy: every prompt](https://claude.ai/artifact/V5aaaUfwmZacHUC3hrZbsX) | Copy tables stand. Buttons and flow follow this document |
| [On-board selection and prompt panel: plan](https://claude.ai/artifact/AthnbHDkC45JEBefBmuF5k), PR #844, OPT-776 | Superseded: the left prompt panel is dropped |
| Design canvases ([modal](https://claude.ai/artifact/PCawj2ZPYKdCugfHS8WDn3), [DON!!](https://claude.ai/artifact/UWpANG2iDuWECuueAdUX3t)) | Visual reference only. Row 5 of the modal canvas (Counter 1 to 6) shows the removed group design |

The reasons behind these decisions are in the [design audit](https://claude.ai/artifact/3BmpJjy7uBFee42GnqGmpM).

## Today on main

Until the tickets for this spec land, the game works as follows.

- Effect prompts render in a centered dialog, `src/components/game/effect-prompt-dialog.tsx`: a title, the source card name, the effect text, the selectable content, and fixed **Skip** and **Confirm** buttons, with a **Hide** button that collapses it.
- A `SELECT_TARGET` prompt whose candidates are all on the battlefield resolves in place on the board, with Confirm and Skip in the top-center effect modal (`board-effect-modal.tsx`).
- The Block Step and Counter Step use the battle step modal. Character Counters drag onto the defending card (`USE_COUNTER`); Counter Events drag onto the player's own field (`USE_COUNTER_EVENT`).
- DON!! returns use stepper dialogs (`don-identity-return-picker.tsx`).
- The waiting player gets only `promptRespondingPlayer` and sees a waiting modal.
- Undo, Show prompt and any Skip the modal does not carry sit at the board's right edge (`turn-controls.tsx`).
- Wire contract: `PromptOptions` in `shared/game-types.ts`. Every effect prompt carries `effectDescription` and an optional `sourceCard`.
