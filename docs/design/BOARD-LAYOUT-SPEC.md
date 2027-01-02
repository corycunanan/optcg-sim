# OPTCG Simulator — Board Layout Spec

_Created 2026-12-07. Settled by Cory, 2026-12-06._

This is the target layout of the game board in the 1920 × 1080 design frame: scale, spacing, Life and DON!! deck, cost area, count badges, buff and debuff diamonds, match stats, and the event log with chat. It is a sibling of the [Prompt Spec](./PROMPT-SPEC.md), which covers every prompt a player answers. It describes the **target design**; most of it is not built yet.

Reference mock: [Board layout iteration](https://claude.ai/artifact/CTZcqstPcgwMwj7HMUpGQB). Values are in board px (the field's own units) unless they say stage px (the 1920 × 1080 frame).

## 1. Frame and scale: match prod

- Use prod's `computeBoardScaling` at 1920×1080. The field scales **1.269×**, its top sits at **y 180** (stage px), the opponent's hand strip spans **y 0–150**, and the player's hand spans **y 910–1060**. That leaves 30px between each hand and the field. The old mocks used 1.12× with the field at y 269, which left too much space under the opponent's hand.
- Row spacing (vertical) is unchanged from prod: rows 112 tall, `ROW_GAP` 20, `MID_ZONE_H` 64.
- The top-center effect modal sits just under the navbar (board y 88; see the Prompt Spec §2), not at board y 6. The opponent's hand strip is hidden while a modal is open (Cory, 2026-12-06); the hand count stays in the match stats corner (§8).

## 2. Horizontal spacing (wider than prod)

- Gaps between zones go up 15%: `CHAR_ROW_GAP` and `LEADER_GAP` 10 → **11.5**.
- Gaps between the side columns (Life/DON!!, Deck/Trash) and the middle zones (Characters, cost area, Leader, Stage) go up 25%: `ZONE_GAP` 32 → **40**.
- So `FIELD_W` grows 888 → **910**, still centered. Row gaps don't change.

## 3. No zone chrome on the field

- No zone borders or dashed slot outlines.
- No zone labels on the board (Life, DON!!, Cost area, Deck, Trash).

## 4. Life and DON!! deck (side column next to the cost area)

- Your side: the left column holds Life on top and the DON!! deck under it. The opponent's is mirrored in the right column: DON!! deck on top, Life below.
- **Life cards are landscape** (rotated 90°, 112×80) and cascade down the column so every card shows a strip and you can see whether it's face up or face down. The top Life card is the one nearest the DON!! deck and is fully visible. In the mock the strip is 15px for 5 cards (`min(30, 60/(n-1))`), with about 20px between Life and the DON!! deck.
- **DON!! deck is fanned:** small portrait DON!! backs (60×84, the original DON!! size), laid out side by side and always spanning exactly the Life column width (112). The step is `52/(n-1)`, and a single card is centered. The top card is on the left (on the right for the opponent). The count badge goes at the end away from the top card.
- The DON!! deck is always adjacent to the cost area.

## 5. Cost area

- **Active DON!!** are packed from the left edge of the cost area, and **rested DON!!** from the right edge. The opponent is mirrored (active right, rested left). Resting a DON!! slides it to the rested group. A DON!! added by an effect joins the group that matches its state, so one added rested lands on the rested side.

## 6. Count badges

- The Deck, Trash and DON!! deck count badges sit **inside** the pile's bottom-right corner, 4px from the edges, and don't stick out. The DON!! fan's badge sits at the end away from the top card.

## 7. Buffs and debuffs (top-left corner of the screen)

- Diamonds with **no panel background, no labels, no legend**.
- Each diamond is a rotated square (44px side in a 64px box) with a type icon: power up, power down, protection, can't attack, cost, Rush (and so on). **Green = buff, red = debuff.**
- **One diamond per individual effect.** One card can produce several diamonds. One effect that covers several cards at once is a single diamond.
- **Nested rows:** 3 per row, 72px apart, and every other row shifts half a step (36px) right and only 36px down, so its diamonds sit in the gaps of the row above.
- **Hover** (and focus) shows a tooltip with the effect name, a Buff/Debuff tag, the affected cards, the duration, and the source card with its origin label (for example "Opponent's Leader effect").
- Only effects on **your** side are shown.

## 8. Match stats (right-hand corners)

- One column per player in their own corner: the **opponent's at top right**, **yours at bottom right**. No header label.
- Rows, each an icon plus a number: **Life, cards in hand, trash, deck, active DON!!**. "DON!! on the field" was removed.
- Live counts: a number that changes flashes gold, and Life at 1 or 0 turns red.
- The trash number stays at the true total while trash cards are laid out in a pick fan or grid. The badge on the pile may show what is left on the pile.

## 9. Event log and chat (bottom-left corner)

- The event log takes the bottom-left area (bottom half of the screen's left side) and has **no label**.
- It is **combined with player chat**: chat lines sit in with the game events, with the sender's name in green (you) or red (opponent).
- **No background by default.** A text shadow keeps the lines readable over the felt.
- Clicking into the chat input, or pressing Enter anywhere, brings in the panel background and border and gives the input a gold outline. Enter sends, Esc leaves, and clicking away fades the background again.
- The newest line is at the bottom, and older lines clip off the top.
- The panel is compact: 240px wide, the bottom 40% of the screen, 14px lines. The dark background stays while focus is anywhere in the panel, so clicking the log while typing keeps it.
- It sits just above the board and under every prompt, scrim, modal and the game-over screen, so a prompt dims the log instead of the log covering the prompt.

## What this replaces

| Source | Status |
|---|---|
| Prompt Spec note that persistent counts beside the board come later | Replaced by the match stats corners (§8) |
| OPT-1057 layout: portrait Life stack with a DON!! deck pile under it | Replaced by landscape cascaded Life and the fanned DON!! deck (§4) |
| `GAME-BOARD-LAYOUT-REFERENCE.md` | Still describes what is on main. This document is the target |
| Event log as the whole left column | The log shares the bottom-left corner with chat (§9). The top-left corner holds the buff and debuff diamonds (§7) |
