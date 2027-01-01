# OPTCG Simulator — Cards and Decks Spec

_Created 2026-12-31. Decisions by Cory, 2026-12-09 to 2026-12-31. Drawn on the [design canvas](https://claude.ai/artifact/Q69kWoSyxQ5ZmRGoED7P8S), pages "Card database v2" and "Deck builder v2", read at version `1798750804`. Reasons and audit: [redesign plan](https://claude.ai/artifact/YCAVxhiS6JVBsYcDAKr4xZ)._

This is the single source of truth for the redesigned Cards page, Your Decks, the deck page and the deck builder dialog. It was built in PRs #933 to #940 and describes what the app does; §16 is what the code did before.

**Which source wins:** Cory's decisions (§2), then this document, then the canvas. `src/app/globals.css` stays the source of truth for token values. Codes in brackets, such as [S1] or [K4], are canvas artboards. Points marked **(proposed)** are not on the canvas and were not decided by Cory; they are listed in §15 and are safe to build unless Cory changes them.

| Section | Artboards |
|---|---|
| §4 Shared pieces | all |
| §5 Cards page | DB2, S2, S3, S4, S5, S6, S7, S13, S14 |
| §6 Card tile and its menus | S1, S10, S11, S12 |
| §7 Card dialog | S8 |
| §8 Your Decks | K1 |
| §9 Deck page | K11 |
| §10 Builder dialog | K2, K3, K4, K5, K6, K7 |
| §11 Import | K9 |

**Out of scope:** K8 (new deck, create or import) and K10 (deck page with sideways stacks) are archived. S9 (advanced effect rules) is parked until Cory revives it. Card rulings are [OPT-1163](https://linear.app/optcg-sim/issue/OPT-1163). The game board, engine and worker do not change.

## 1. Principles

1. **Art first.** A card shows only its art at rest. Names, stats and controls come on hover, focus or tap.
2. **Card actions sit on the card's bottom edge**, full width. The art picker is the one control at the top left.
3. **Reuse the board's behavior.** Same tooltip, 150ms tooltip delay, 4° tilt and 260ms flip as in a game.
4. **Rows of controls fill their width with even gaps.** Quick filter buttons are the exception: they hug their labels.
5. **Deck facts are badges**, everywhere: colors, card count, Ready.
6. **Nothing needs hover.** Everything also works by keyboard and touch (§13).

## 2. Decisions

Cory's answers from 2026-12-31. They override the canvas.

| Topic | Decision | Where |
|---|---|---|
| New deck from a card | A Leader starts a deck directly. Any other card opens the builder on Leader pick with that card already added. | §6.4 |
| Test Order, Export | In the deck page settings menu, with Rename, Duplicate and Delete | §9.4 |
| Rule problems | The count badge stays yellow until the deck is legal; tapping it lists the problems. Ready means legal, not just 50 cards. | §4.3 |
| Loading more cards | Infinite scroll | §5.8 |
| Admin card browser | Keeps today's design, on its own copy of the current browser | §14 |
| Rulings | Left out of the card dialog, ticketed separately | §7 |
| Sidebar counts | Fixed totals that don't react to other filters | §5.4 |
| Old tickets | OPT-784 and OPT-785 are part of this project | §5.4 |
| Your Decks | Search and the color filter are dropped; delete moves to the deck page | §8 |
| Titles | Keep the current uppercase style; the canvas's title case was mockup only | §3.2 |
| Signed-out visitors | See Add to deck; it asks them to sign in, then returns to Cards | §6.5 |
| Art picked on a tile | Lasts until reload; used when the card is new to a deck | §6.3 |
| Adding from Cards | Saves right away | §6.4 |
| Closing the builder | Unsaved changes ask first: save, discard or keep editing | §10.8 |
| Changing Leader | Removes cards the new Leader can't use and says how many; Discard brings them back | §10.3 |
| Deck page preview | Stacked, Grid with counts, Every card, and a DON!! toggle; remembered per browser | §9.3 |
| Deck tile cards | The four with the most copies, ties by higher cost | §8 |
| Quick filters | A filter that turns off clears its picks. Only Stages turns off Power, Counter and Attribute. | §5.3 |
| Card effect list | Short friendly list, mapped to the detailed effect tags (21 entries on the canvas) | §5.4 |
| First view of Cards | Latest booster set, as today | §5.1 |
| Browse sets page | Retired; its address leads to Cards | §14 |
| Small screens | Built for 1280px and wider; below that, columns stack and the builder fills the screen | §12 |
| Banned cards | Hidden in card search and the builder; a checkbox in Settings shows them and lets decks take them (2027-01-01) | §4.6 |
| Decks with a ban | A red "Not legal" badge (2027-01-01) | §4.3 |

Three points were not asked and follow today: the home page stays reachable from the logo, search needs 3 characters, and old deck links keep working.

## 3. Tokens and scales

The canvas is 1440 px wide with hand-written values. Build with the tokens and steps below, never with the canvas's raw numbers. Component widths and heights are given in px and are sizes, not spacing.

### 3.1 Colors

| Canvas value | Used for | Token | Utility |
|---|---|---|---|
| `oklch(22% .04 245)` | Page | `--surface-page` | `bg-background` |
| `oklch(27% .04 245)` | Buttons at rest, menus, dialog header and footer, small dialogs | `--surface-panel`, `--surface-overlay` | `bg-card`, `bg-popover` |
| `oklch(32% .04 245)` | Hover, selected segment | `--surface-raised` | `bg-secondary` |
| `oklch(37% .035 245)` | Inputs, import summary | `--surface-inset` | `bg-muted` |
| `oklch(18% .02 245)` | Navbar; card controls on their own hover | `--surface-nav` | `bg-surface-nav` |
| `oklch(30% .05 75)` | Button with picks, effect chips | `--accent-soft` | `bg-accent-soft` |
| `oklch(78% .14 75)` | Main action, picked border, focus, checks | `--accent` | `bg-primary`, `border-gold-500` |
| `oklch(78% .12 75)` | Gold text | `--accent-text` | `text-gold-600` |
| `oklch(64% .13 75)` | Edge of gold fills | `--accent-fill-border` | `border-accent-fill-border` |
| `oklch(45% .06 75)` | Navbar bottom line only | `--accent-border` | `border-border-accent` |
| White at .72 / .58 / .42 | Secondary, tertiary, disabled text | `--text-secondary`, `--text-tertiary`, `--text-disabled` | `text-content-*` |
| White at .10 or .14 | Dividers, control borders | `--border-subtle` | `border-border` |
| White at .18 | Menu and dialog borders | `--border-strong` | `border-border-strong` |
| `oklch(78% .18 90)` | "Not ready" count badge | `--card-yellow` with `--card-yellow-fg` and `--card-yellow-border` | `bg-card-yellow text-card-yellow-fg border-card-yellow-border` |
| `oklch(70% .17 25)` | Errors, delete | `--error`, `--destructive` | `text-error`, `Button variant="destructive"` |

Card color swatches use `COLOR_SWATCH_CLASSES` in `src/lib/cards/colors-ui.ts`.

### 3.2 Type

- Page and dialog titles use `.font-display` (Erode 600, uppercase, 0.025em). Page titles are 30px (`text-3xl`), By type section titles 20px (`text-xl`), small dialog titles 20px. Copy in this document is written in normal case; the class sets the uppercase.
- Body and controls are Public Sans 14px (`text-sm`). Control labels are weight 500; headings inside menus and the sidebar are 600.
- Card IDs in the card dialog and the import box are Geist Mono. The ID in List rows is **not** mono.
- 12px (`text-xs`) appears only inside `Badge`.

### 3.3 Spacing, radius, shadow

Spacing is 4, 8, 12, 16, 20, 24, 32, 40, 48 or 64 px. Chrome corners are `rounded-md` (2px), badges `rounded` (4px), and every card face, thumbnail and card-art crop is `rounded-card` (4% of its size). Shadows are the hard offsets: `shadow-sm` for cards at rest, `shadow-md` for menus, `shadow-lg` for dialogs.

### 3.4 Canvas values with no match

| Canvas value | Where | Use |
|---|---|---|
| `oklch(24% .04 245)` | Cards sidebar, builder dialog body | `--surface-page`. The dividers and the panel-colored header and footer keep the areas apart. |
| `oklch(22% .005 245)` | Dark badges for color, type and Ready | `--surface-inset` with `border-border-strong`. The board's `--gb-*` colors stay on the board. |
| `#000` | Number badge | `--surface-nav`, the darkest app surface |
| White at .28 and .40 | Borders on badges and card art | `--border-strong` (.18) |
| Black at .35 | Darkened card on hover | New semantic token `--card-hover-shade` (`black / 0.35`), added once in `globals.css`. `--overlay-light` (.52) is too dark over art. |
| Black at .60 and .70 | Behind dialogs | `--overlay` |
| `0 12px 32px`, `0 24px 64px` blurred shadows | Menus, dialogs | `shadow-md`, `shadow-lg` |
| 3, 6, 8 and 12 px corners | Thumbnails, cards, dialog art | `rounded-card` |
| 6 px spacing | Badge padding, small gaps | 8px |
| 10 px spacing | Small gaps | 8px |
| 14 px spacing | Inside panels | 16px |
| 18 px spacing | Inside panels | 20px |
| 28 px spacing | Between dialog groups | 24px |
| 22 px (count badge) | On-card count | Badge height 24px |
| 28, 30 px buttons | Steppers, By type header, effect chips | 32px (`size="icon-sm"`, `size="sm"`) |
| 12 px label | "Card layout" in the preview menu | 14px |

36 px controls are kept (`h-9`): search bars, toolbar buttons, menu rows, header icon buttons. `Button` has no 36px size today, so add one in OPT-1140 rather than overriding the height at each use **(proposed)**.

### 3.5 Motion

| What | Timing |
|---|---|
| Card darkens, controls fade in | 150ms, ease-out |
| Tilt | Follows the pointer, up to ±4°, 700px perspective, the board's `TILT_SPRING` |
| Card tooltip | Opens after 150ms on a card (`CARD_TOOLTIP_DELAY_MS`); moving to a neighbor within 300ms opens it at once |
| Front/Back flip | 260ms, `motionPresets.board.card.flip`, every card at the same time |
| Loading pulse | 1.6s, opacity 1 to 0.6 and back |
| Menus and dialogs | What the shared `Popover` and `Dialog` already do |

With reduced motion: no tilt, no pulse, and the flip swaps faces at once.

## 4. Shared pieces

### 4.1 Navbar

64 px high, tabs **Play / Decks / Cards**. The Home tab goes away. The navbar had no logo, so OPT-1143 added one: the wordmark "OPTCG", which links to `/` **(proposed)**. Nothing else changes. The friends rail stays where it is, and page widths below are measured without it.

### 4.2 Number badge

Black fill (`--surface-nav`), white 12px/600 digits, 4px corner, `border-border-strong`, height 20, padding 0 8, at least 20 wide. Used for every count: filters, sort rules, picks, deck count in "Your Decks", copies on a card. Hidden at 0. Never gold.

### 4.3 Color badge and deck status badge

Both are 24 px high, 12px/500, padding 0 8, 4px corner, 8 apart.

- **Color badge:** a 12px swatch, 8px gap, the color name in white on the dark badge fill. One badge per Leader color. This replaces `ColorChip` wherever deck colors show.
- **Deck status badge**, one of two forms:

| Deck | Badge |
|---|---|
| A banned card, a banned Leader or a banned pair | Red, "Not legal"; with other than 50 cards, the yellow count follows it |
| Any other rule broken, including the wrong count | Yellow, "38/50 cards" |
| Legal | Dark, "Ready" |

A deck with 50 cards that breaks a rule other than the ban list reads "50/50 cards" in yellow. The same text is used on tiles, the deck page and the builder header (the canvas's "38 / 50" in the builder is replaced).

**Problem list.** The red and yellow badges are one button. It opens a 320px popover **(proposed layout)**, 8px below the badge, padding 16: heading "Not ready yet", or "Not legal" (14/600), then one row per broken rule, 12 apart, in this order. "Ready" is plain text, not a button. Accessible name: "38/50 cards. Show deck problems.", or "Not legal, 38/50 cards. Show deck problems."

| Rule in `validation.ts` | Text **(proposed)** |
|---|---|
| `leader` | Pick a Leader. |
| `deck-size`, under | Add 12 more cards. / Add 1 more card. |
| `deck-size`, over | Remove 2 cards. / Remove 1 card. |
| `copy-limit` | Too many copies (limit 4): Nami (5). |
| `color-affinity` | Doesn't match your Leader's color: Nami, Usopp. |
| `leader-deck-restriction` | {Leader} can't use: Nami, Usopp. |
| `ban-status`, the Leader included | Banned: Nami. |
| `banned-pair` | Can't be in the same deck: Nami and Usopp. |
| `restricted` | Restricted to 1 copy: Nami (2). |
| `no-leaders-in-deck` | Leaders can't be in the main deck: Nami. |

A row names up to 5 cards, then "and 3 more". In the builder, pressing a card name scrolls the deck column to that card and focuses it. The list updates while it is open and closes itself when the deck becomes legal. `validateDeck` decides the rules; the list only words them.

### 4.4 Menus

Popover color and strong border, `shadow-md`, 4px from their button (6 for Sort becomes 4). Rows are 36 high unless stated, padding 0 12, 14px, hover raised. A picked row has a gold check or checkbox. One menu open at a time. Esc closes the menu first and returns focus to its button; it never closes the dialog behind it. Clicking outside closes it. Menus open upward when there is no room below.

### 4.5 Search bar with set picker [S13]

One bar, 36 high, inset fill, one border around the whole bar: set button (120 wide, chevron), divider, input, divider, 40px search button with a magnifier. Any focus inside draws a 2px gold outline around the **whole** bar.

- Input placeholder: "Search names, effect text and traits".
- Search runs 300ms after typing stops, on Enter, or on the search button. Under 3 characters it does not run by itself; pressing Enter or the search button then shows "Enter at least 3 characters" below the bar, 14px tertiary, until the text changes. Emptying the box removes the search.
- The set button reads "All sets", the set's name when one is picked, or "3 sets".

**Set menu:** 264 wide. "Find a set" input (focused on open, 36 high, 8px around it), then a 40px "Select all" / "Unselect all" row with a three-state checkbox, then set rows, list at most 252 high.

- Order: OP newest first, EB newest first, PRB, then ST newest first; promo and anything else last. Sets already picked when the menu opens are listed first; the order does not jump while it is open.
- Typing ignores dashes, spaces and case, so "op1" finds OP-01 and OP-10 to OP-19. "Select all" then acts on the listed sets only.
- No match: "No sets match". There is no Clear button.
- No sets picked and all sets picked both mean "All sets".

### 4.6 Settings and banned cards

**Settings** is a row in the account menu that opens a small dialog **(proposed place)**. It has one checkbox, "Show banned cards", off by default and remembered per browser. Signed-out visitors have no account menu.

| | Off | On |
|---|---|---|
| Cards page, its totals and sidebar counts | Without banned cards | With them |
| Builder search and Leader pick | Without banned cards and Leaders | With them |
| Add to deck | Refuses a banned card, or the second half of a banned pair | Takes both; the deck turns "Not legal" |

The setting only changes what is offered. A banned card already in a deck stays there, its card dialog still opens, importing a list takes what the list says, and a deck with a ban can't start a game either way. A link that filters by ban status itself (`ban=BANNED`) still shows what it asks for. The admin card browser always shows every card.

## 5. Cards page (`/cards`) [DB2]

### 5.1 Layout

```
┌ navbar, full width ─────────────────────────────────────────────┐
├ sidebar 296 ┬ header, pinned ───────────────────────────────────┤
│ Filters 2   │ Cards                                             │
│ ─────────── │ [Sets ▾| search ........ |🔍] [Sort 2] │ [By type|Grid|List]
│ Trait       │ [Color][Type][Cost][Power][Counter][Attribute]    │
│ Card effect ├───────────────────────────────────────────────────┤
│ Rarity      │ cards, 5 across                                   │
```

- The sidebar runs from the navbar to the bottom of the window. The header fills the rest of the width, and its divider reaches the sidebar and the window's edge.
- Header: padding 32 on all sides, 16 between the title and the search row, 12 between the search row and the quick filters, bottom divider. It stays in place while the cards scroll under it. Title "Cards", no count.
- Search row, 12 apart: search bar (fills), Sort, a 1 × 24 divider, Display.
- Cards start 32 below the header with 32 at the sides and bottom.
- The first visit, with nothing in the address, opens on the latest booster set, with that set shown in the set button. Choosing "All sets" is remembered in the address as `set=all`, as today.
- Search, sets, filters, sort, display and the open card all live in the address, so links, reload and the Back button work. Links that use today's parameters keep working. A pick for a filter that is off (§5.3) is dropped when a link loads.

### 5.2 Sort [S2]

Button 36 high, "Sort" plus the number badge, gap 12. With any rule it has the accent-soft fill and a gold border. With no rules the order is set number, ascending.

The popover is 440 wide, padding 8, one 44px row per rule, 8 between parts: drag handle (24 × 32), field select (fills), direction select (136), × (32). A full-width divider, then "+ Add sort" and "Delete sort" (removes every rule).

- Fields: **Set number, Cost, Power, Counter, Name.** Each can be used once; "+ Add sort" is hidden when all five are. The canvas's Color field is dropped and "Set no." is written "Set number".
- Directions: "Ascending", "Descending". A new rule starts ascending. Rules apply top to bottom, with set number as the last tie-break. Cards missing a value come last in both directions.
- Dragging: the row goes to 60% opacity on the raised fill and rows move out of its way. No gold drop line. On the handle, Up and Down move the rule by keyboard.

### 5.3 Quick filters [S14]

**Color, Type, Cost, Power, Counter, Attribute.** Buttons are 36 high, padding 0 12, 12 apart, as wide as their label. With picks: accent-soft fill, gold border, number badge. Every menu is multi-select, 216 wide, list at most 252 high, and stays open while picking. Picked rows have a gold checkbox and the accent-soft fill, here and in the set menu. The card counts the canvas draws beside these options are left out: only the sidebar lists have counts (OPT-1137).

| Filter | Options |
|---|---|
| Color | Red, Green, Blue, Purple, Black, Yellow, each with a 12px swatch |
| Type | Leader, Character, Event, Stage |
| Cost | 0 to 10, one row each; search box "Find a cost" |
| Power | 0 to 13000 in steps of 1000; search box "Find a power" |
| Counter | None, +1000, +2000 |
| Attribute | Slash, Strike, Ranged, Special, Wisdom |

Only lists longer than 7 have a search box. Picks inside one filter mean "any of these"; different filters must all match. The sidebar lists work the same way.

A filter turns off when no card could match it. It is then drawn in disabled text, stays in place, explains itself in a tooltip on hover or focus, and **loses its picks**. Turning it back on starts it empty.

| Picked types | Cost | Power | Counter | Attribute |
|---|---|---|---|---|
| None | on | on | off | on |
| Includes Character | on | on | on | on |
| Only Leader | off | on | off | on |
| Leader with Event or Stage | on | on | off | on |
| Only Event, only Stage, or both | on | off | off | off |

Tooltips: Counter, "Set Type to Character to filter by counter". Cost, "Leaders have no cost". Power and Attribute, "Events have no power", "Stages have no power", "Events and Stages have no power", and the same three with "attribute".

### 5.4 Sidebar [DB2, S3]

296 wide with a right divider. A pinned "Filters" header (14/600, padding 20, number badge) and a gold "Clear all" text button at its right, shown when the count is above 0. The count and "Clear all" cover the sidebar **and** the quick filters. "Clear all" keeps the sets, the search and the sort.

Below it, three lists are always open: **Trait, Card effect, Rarity.** They share the height equally, at least 204 each; when the window is too short the sidebar scrolls. Each list has:

- a heading (14/600) with a number badge for its picks, 16 above it;
- a search box 36 high (12 above, 20 at the sides, 8 below) with a magnifier, and an × once something is typed: "Find a trait", "Find an effect", "Find a rarity". Esc clears it;
- its own scroll area with 32px rows, padding 0 20: 16px checkbox, 12 gap, name, and the number of cards at the right in tertiary text;
- "No matches" when nothing fits the typing.

Counts are fixed totals over all cards, banned ones only when they are shown (§4.6). Picks move to the top only when the list's search text changes, so rows never jump under the pointer.

- **Trait:** alphabetical.
- **Rarity:** Leader, Common, Uncommon, Rare, Super Rare, Secret Rare, Special, Treasure Rare, Promo.
- **Card effect:** On Play, When Attacking, Activate: Main, Counter, Trigger, On K.O., K.O., Bounce, Draw, Search deck, Play from trash, DON!! ramp, Add to Life, Power up, Power down, Rest, Blocker, Rush, Double Attack, Banish, No effect. The mapping to effect tags belongs to OPT-1137.

### 5.5 Grid [DB2]

The default display. 5 across, 20 between. Tiles are described in §6.

The Display control is one 36px segmented control in this order: **By type, Grid, List**. The selected segment has the raised fill.

### 5.6 By type [S4]

Four sections, Leaders, Characters, Events, Stages, 24 apart. Each starts with a 32px button: caret, title (20px display type), number of matching cards (14px secondary). Pressing it folds the section. Sections with no matches are hidden. Sorting applies inside each section, and the grid inside is the same as §5.5.

### 5.7 List [S5]

One bordered list; rows have padding 12 / 16, 16 between the art and the text, and a divider. The art is 48 wide. Text is at most two lines, 8 apart. Groups in a line are 16 apart and badges in a group are 8 apart.

1. `(OP01-016)` 16px regular white, name 16/600, color badges, attribute badges; the type badge is right aligned.
2. Stat badges (tertiary label, white value), then trait badges.

Stats a card doesn't have are left out: no Counter on a Leader, no Power on an Event. A Leader shows Life in place of Cost. There is no effect text. The whole row opens the card dialog; hover gives it the raised fill. The game tooltip opens beside the art, after the same 150ms. On hover or focus the art picker and the deck button (§6.2) appear at the right end of line 2, side by side, the deck button 160 wide **(proposed placement; the canvas rows have no controls)**.

### 5.8 Loading, more cards, empty and errors

- **First load** [S6]: 10 blank cards with the pulse. No visible text; the region is `aria-busy` with the name "Loading cards". List shows 6 blank rows **(proposed)**.
- **Changing a filter:** the current cards stay until the new ones arrive, at 60% opacity after 300ms **(proposed)**. The page goes back to the top.
- **Infinite scroll:** the next cards load before the end is reached, about one screen ahead, with one row of blank cards while waiting. At the end, "That's every card that matches." in tertiary text, 32 below the last row **(proposed copy)**. No card repeats or goes missing between loads. Coming back from another page returns to the same place when possible.
- **No match** [S7]: centered, 64 above, "No cards match" (20/600), one 16px line and two 36px buttons, "Clear search" and "Clear all filters", each shown only when it applies.
  - Search and filters: "Nothing matches “zoro” with the 3 filters you picked."
  - Search only: "Nothing matches “zoro”."
  - Filters only: "No card fits the 3 filters you picked." (one filter: "the filter you picked").
  - If a set is picked too, a third button "Search all sets" is added **(proposed)**, because "Clear all filters" keeps sets.
- **First load fails (proposed):** same layout, "Couldn't load cards", "Check your connection, then try again.", button "Try again". Filters stay as they were.
- **More cards fail (proposed):** the loaded cards stay; a row under them says "Couldn't load more cards." with "Try again".
- **Too many requests (429, proposed):** "Too many searches at once. Wait a moment, then try again."

## 6. Card tile [S1]

### 6.1 Rest and hover

A 63:88 card, `rounded-card`, `shadow-sm`, art only. A failed image shows the card's name and ID on the panel fill **(proposed)**.

On hover the art darkens, the tile tilts toward the pointer and the controls fade in. It does **not** grow, and it goes flat while the pointer is within 48px of the top or bottom edge so the controls stay still. After 150ms the board's card tooltip opens, 352 wide, 8 to the right; for the last two columns, 8 to the left. It hides while one of the tile's menus is open, and the tile keeps its hover look for that time.

Clicking the art opens the card dialog. In the builder it does something else (§10).

### 6.2 Controls

Both are 32 high, padding 0 8, 8px in from the card's edges: white on the darkened art with no fill, and the navbar fill while hovered or open. A soft gradient behind each control darkens the art further, because white text over a printed name plate was unreadable; on touch screens, where the controls always show, only the gradients do **(proposed)**.

- **Art picker,** top left: picture icon and "1/3". Not shown for cards with one art.
- **Deck button,** bottom, full width: label left, chevron right.

| The card is in | Label |
|---|---|
| none of your decks | Add to deck |
| one deck | the deck's name, cut with "…" |
| more | In 3 decks |

### 6.3 Art menu [S12]

192 wide, rows 44: a 22 × 31 thumbnail, the label (Original, Parallel, Treasure and so on, from the card's art data), gold check on the current one. Up and Down move, Enter picks. Picking swaps the art on the tile and closes the menu. The pick lasts until reload. It is saved to a deck only when it adds that card to the deck for the first time; a deck that already has the card keeps its art.

### 6.4 Deck menu [S10]

296 wide, the button's left edge.

1. A text box, focused on open: "Find or name a deck".
2. Your decks **that can take this card**, last edited first, list at most 264 high. Rows are 52: Leader thumbnail (27 × 38), name (14/600), "38/50 cards", and at the right a stepper: 32px − and + around the number of copies. A deck without the card shows only the +.
3. A divider and a 44px button, "New deck" and a plus, centered. With text typed it reads "Create “Red Zoro”".

Rules:

- A deck can take a card when color, the Leader's own deck rules and bans allow it. Settings can lift the bans (§4.6). A full deck that qualifies is listed with + off.
- + turns off at the card's copy limit or at 50 cards, and stays visible in disabled text. Cards the rules allow in any number stop only at 50.
- The order stays put while the menu is open, even though each change makes a deck the last edited.
- Every press saves right away. The number changes at once, and one toast confirms it, "{Deck} now has 3 copies" or "Removed from {Deck}"; more presses update that toast instead of adding new ones. If saving fails the number goes back and the toast says "Couldn't update {Deck}." and why **(proposed copy)**. Quick presses are never lost or counted twice.
- Nothing listed: "None of your decks can take this card yet." Nothing matches the typing: "No deck with that name yet."

**New deck.** This replaces the canvas's S11.

- **From a Leader:** the menu shows no decks. The box says "Name your new deck" and the note "A Leader starts its own deck." Pressing the button makes the deck at once, named "Untitled Deck" if nothing was typed, with the picked art. A toast says "Created “Red Zoro”" with an "Open deck" button that goes to its deck page.
- **From any other card:** the builder opens on Leader pick (§10.3) with one copy of the card waiting and the typed name filled in. The count reads "1/50 cards". Nothing is saved until Save. If the picked Leader can't use the card, it is left out and a toast says "{Card} was left out. {Leader} can't use it." **(proposed copy)**.

### 6.5 Signed out

The deck button reads "Add to deck". Pressing it opens a small menu in the same place **(proposed layout)**: "Sign in to add cards to a deck." and a gold "Sign in" button. After signing in the visitor returns to the same Cards address, filters included. The card is not added for them.

## 7. Card dialog [S8]

1040 wide, at least 660 high, padding 32, 32 between columns, 96 from the top or centered when the window is shorter. The left column is 360 wide.

- **Left:** the art, then art thumbnails (48 × 67) with the selected art's label beside them; the selected one has a 2px gold ring. It starts on the art picked on the tile, and changing it changes the tile.
- **Right:** ID (mono) · colors · type; the name as a 30px display title; a 36px close button. Then stats 40 apart (label 14 tertiary, value 20/600), attributes and traits as badges, the effect text and the Trigger in a 16px box with padding 16, and the ban or restriction notice as today.
- **"Find cards with the same effect":** 32px accent-soft chips, one per Card effect entry the card has. The section is hidden when it has none. Pressing one closes the dialog and shows Cards with only that effect picked, all sets, no search **(proposed)**.
- **Add to deck:** gold, 40 high, bottom right, a plus after the words. Opens the deck menu (§6.4) above it. The label is always "Add to deck".
- **Previous and next:** 48px arrow buttons outside the dialog, 88px from the window's edges, and the Left and Right keys. They follow the current order across everything loaded and load more at the end. The button is hidden at the first or last card. No "5 of 16" text. Arrow keys do nothing while a text box or menu has focus.
- The open card is in the address, so it can be shared. Back closes the dialog.
- No Rulings section.
- Loading: the art shows at once, the text as blank lines. Failure: "Couldn't load this card." with "Try again" **(proposed)**.

## 8. Your Decks (`/decks`) [K1]

Page padding 32 at the top and 64 at the sides, 24 between the title and the tiles. Title "Your Decks" with the number of decks as a badge. Tiles are 4 across, 24 between columns and 32 between rows.

A tile, top to bottom:

- **Art,** 212 high: the Leader in a 152px panel, then a 2 × 2 of deck cards, 4 between. Hover darkens it. The four are the cards with the most copies, ties by higher cost, then by set number. Missing ones are blank panels.
- **Name,** 16/600, 12 below, one line.
- **Badges,** 8 below: one color badge per color, then the status badge.

The tile opens the deck page. The yellow status badge is its own button and opens the problem list instead.

**New deck** is the first tile: dashed border, a 36px gold plus and "New deck". It opens the builder on Leader pick. Decks follow, last edited first.

There is no search, color filter or delete. With no decks, the New deck tile stands alone with "You have no decks yet." under the title **(proposed)**. Loading shows 4 blank tiles. If loading fails: "Couldn't load your decks." with "Try again" **(proposed)**. Signed-out visitors go to sign in, as today.

## 9. Deck page (`/decks/[id]`) [K11]

Read only. This is where a deck opens from Your Decks and from old deck links.

### 9.1 Header

Pinned, full width, padding 32, bottom divider, 16 between items: back button (36, "Back to your decks"), title (the deck's name, 30px display) with the badges 8 below it, then at the right **Front/Back** (160 × 36), **Preview** (eye, 36), **Settings** (36) and a gold **Edit deck** (36). The Leader's name is not shown. Edit deck opens the builder over this page. Only the deck's owner can see the page.

### 9.2 Cards

1152 wide at most, centered, starting 32 below the header. Each group hugs its cards; groups wrap, centered, 20 apart. Order: Leader, then Characters, Events and Stages, by cost and then name. No labels and no dividers.

Cards are 108 × 151. Copies stand upright behind the first, each 18 further right, at 70% brightness, so four copies take 162. The **DON!! deck** is below, 32 down, with no divider: 10 cards, each 40 further right.

Cards have no controls. Hover or focus shows the tooltip, but not while the cards are face down. Clicking a card does nothing.

### 9.3 Front/Back and Preview

**Front/Back** flips every card at once to the deck's card back and DON!! back, or the game's defaults if none was picked. It always starts on Front.

**Preview** is a 208px menu: a "Card layout" label, then Stacked, Grid with counts, Every card, then a divider and a "Show DON!! cards" checkbox. Defaults: Stacked, shown. The choice is remembered per browser, for all decks.

| Layout | Cards | DON!! |
|---|---|---|
| Stacked | Fanned copies, as in §9.2 | Fanned, 40 per card |
| Grid with counts | One card each, "×4" number badge 8px from the bottom right corner; no badge for one copy | One card with "×10" |
| Every card | Every copy on its own, 20 apart | 10 cards, 20 apart |

### 9.4 Settings menu

The canvas has only the button; the menu's layout is **proposed**. 208 wide, rows 36, in this order:

- **Rename:** a 400px dialog with one text box, Cancel and Save.
- **Duplicate:** makes "{name} copy" and opens it. Toast: "Deck duplicated".
- **Test Order:** today's editor in a dialog, with Cancel and Save. Below the cards it needs, it shows today's message.
- **Export:** copies the same text as today's export, which import can read. Toast: "Deck list copied".
- Divider, then **Delete** in red: "Delete “{name}”?", "This can't be undone.", Cancel and Delete. Afterwards: Your Decks and the toast "Deck deleted".

A failed action keeps its dialog open and shows its error there.

### 9.5 States

Loading: the header's shape and blank cards. A missing deck, or someone else's: "Deck not found" and a "Your Decks" button. A deck with no cards shows the Leader and the DON!! deck, with "No cards yet." between them. Any other failure: "Couldn't load this deck." and "Try again" **(all proposed)**.

## 10. Builder dialog

### 10.1 Frame

A dialog over the page it was opened from, 32px from every window edge, at most 1376 wide. Header and footer stay in place; the parts between them scroll. It is opened by New deck (Your Decks), Edit deck (deck page) or "New deck" on a card. It has its own address, `/decks/new` for a new deck and `/decks/[id]/edit` for a saved one, so reload and Back work. Closing returns to the page it was opened from; opened from a link, `/decks/new` closes to Your Decks and `/edit` closes to the deck page. `/decks/[id]` is now the deck page.

**Header,** 72 high, panel fill, padding 0 24, 16 apart: Leader thumbnail (36 × 50, "Change Leader"), the deck name as a text box (20/600, "Deck name"), color badges, status badge, close (36). Before a Leader is picked there is no thumbnail or color badge.

**Footer,** 72 high, on every screen: **Discard** then a gold **Save** at the right, 36 high, 12 apart.

- Both are off (disabled text) until something changes. On a new deck Discard is always on. Save also needs a Leader; without one it explains "Pick a Leader to save".
- **Save** keeps the builder open and turns both buttons off again. While saving it reads "Saving…". A new deck moves to its `/edit` address on the first save.
- **Discard** goes back to the last save and closes, without asking. On a new deck nothing is kept.
- An unfinished or illegal deck can be saved. An empty name is saved as "Untitled Deck".

### 10.2 The rule for the two columns

The right column's switches decide what the left column shows.

| Right column | Left column | Artboard |
|---|---|---|
| Deck, Front | Card search | K2, K4 |
| DON!!, Front | DON!! art | K5 |
| Deck, Back | Card backs | K6 |
| DON!!, Back | DON!! backs | K7 |

### 10.3 Leader pick and Change Leader [K3]

One full-width screen. A fixed bar (padding 20 / 32, bottom divider) has a "Search Leaders" box, six color buttons (36 high, more than one can be on) and the import button. Below it, 6 cards across, 20 between, padding 24 / 32. No heading and no Choose button: clicking a card picks it and goes to the card search. Hover shows only the art picker and the tooltip. Leaders are listed newest set first **(proposed)**.

Pressing the Leader in the header, or in the deck column, opens this screen again with the current Leader ringed in gold. A "Back to deck" button at the left of the bar leaves it without a change **(proposed)**. The Leader can't be changed while the cards are face down.

A new Leader **removes** the cards it can't use, by color or by its own deck rules. A toast says "Removed 3 cards {Leader} can't use." or "Removed 1 card {Leader} can't use." **(proposed copy)**, counting copies. Nothing is said when nothing is removed. Discard brings everything back. Any Test Order is cleared, as today.

### 10.4 Card search [K2]

The left column fills the space left by the deck column (783 at 1376). Its fixed bar (padding 20 / 24, 12 between) has the search bar from §4.5 and a 36px **Filters** icon button with a number badge over its top right corner.

**Filters** is one 288px menu with two columns: Type (Character, Event, Stage) and Color at the left, Cost (0 to 10) at the right. Rows are 32, headings 14/600. Colors the Leader doesn't have are in disabled text and can't be picked. No picks means every card the Leader can use; cards it can't use never appear. All sets are searched. Order: cost, then set number **(proposed)**.

The grid is 4 across, 16 between, padding 20 / 24, with infinite scroll. Tiles behave as in §6.1, except:

- **Clicking the art adds a copy.** At the limit nothing happens.
- At rest, a card in the deck shows its number of copies in a badge, 4px from the bottom right corner.
- On hover the bottom edge has a full-width 32px stepper: −, the number, +. At 0 it is one button, "Add" with a plus.
- + turns off at the copy limit or at 50 cards.
- The art picker sets which art the deck uses. For a card already in the deck it changes all its copies.

No match: "No cards match." and "Clear filters" when any are on. Failures as in §5.8, inside the column.

### 10.5 Deck column [K2, K4]

593 wide with a left divider. Its fixed bar (padding 20 / 24, 12 between) has **Deck / DON!!** and **Front / Back**, equally wide, then the import button and a **View** button (36) with a 168px menu: Grid, List. The view is remembered per browser **(proposed)**.

**Grid:** 4 across, 16 between, padding 20 / 24. The Leader is first, then Characters, Events and Stages with a divider and 20 of space between groups. No labels on screen; screen readers get "Characters, 24". Each card shows its number of copies at rest and, on hover, the same bottom-edge stepper as the card search. (The canvas draws this one at the top; the bottom-edge rule wins.) Taking the last copy off removes the card. Clicking the art adds a copy; clicking the Leader opens Leader pick.

**List:** rows 48: thumbnail (28 × 39), cost (24 wide), name, stepper always shown. The Leader's row is 56 and opens Leader pick.

Cards named by a broken rule are darkened, in Grid and List, and their accessible name gains "breaks a deck rule". Empty: "No cards yet." and "Click a card to add it."

### 10.6 DON!! and card backs [K5, K6, K7]

- **DON!!** shows your 10 DON!! cards, 4 across, the short last row centered. In List it is one row, "DON!! ×10" **(proposed)**.
- **Back** flips the right column's cards in 260ms. Face-down cards have no counts, steppers or tooltip, and the Leader flips too. In List, rows show the back as their thumbnail and hide the stepper.
- Going back to the card search brings back its search, filters and scroll position.
- **The pickers** on the left have no bar. 4 across, 16 between, padding 20 / 24. The selected one has a 2px gold ring, 2px outside the card; hover darkens. The first choice is always the default. One click selects it, and the right column changes at once.
- The options are today's: `DON_OPTIONS`, `SLEEVE_OPTIONS` and `DON_BACK_OPTIONS`.

### 10.7 Saving and errors

- Save fails: the builder stays open with every change kept. A toast uses today's words: "Save failed: {message}", or "Save failed. Your changes are still here — try again."
- A closed or reloaded tab: unsaved work is recovered as today.
- Signed out in the meantime: "Sign in again to save. Your changes are still here." with a "Sign in" button **(proposed)**. The changes are kept with today's snapshot.
- Deck changed elsewhere: today's "Newer saved version exists" dialog stays for recovered work. Saving over a deck that changed since it was opened asks first, with "Keep editing" and "Save anyway".
- Deck doesn't load: "Couldn't load that deck." with "Try again" and "Close" **(proposed)**.

### 10.8 Closing with unsaved changes

Close, Esc, a click outside, a link and the browser's Back button all ask first when something has changed. Layout and words are **proposed**:

> **Unsaved changes**
> “Red Zoro” has changes you haven't saved.
> [Keep editing] · [Discard] · [Save]

Save is gold, saves and then leaves; if saving fails the builder stays open. Without a Leader, Save is off. Discard is red. Keep editing, Esc and a click outside all go back to the builder, and Keep editing has the focus. Reloading or closing the tab shows the browser's own warning, as today. This replaces today's "Discard & Leave" / "Stay" dialog. The footer's Discard doesn't ask, because it is already the explicit choice.

## 11. Import [K9]

A 560px dialog over the builder: 64px header "Import Deck" with a close button, and padding 24. Opened from Leader pick or the deck column.

1. "Paste your deck list below. Supports `4x OP01-004` or `4 Card Name (OP01-004)` formats, with optional section headers."
2. If the deck has cards: "Importing replaces the cards in this deck."
3. A 10-row text box, mono 14.
4. **Cancel** and **Parse**. After Parse the results show and the button becomes **Import**. Editing the text goes back to Parse.

| Result | Text |
|---|---|
| Can't read a line (error color) | Line 3: No card ID found |
| Unknown card (error color) | Line 3: Card not found: OP99-001 |
| Too many copies (gold border) | Nami (OP01-016): importing 4 of 6 copies (copy limit 4) |
| Summary (inset box) | Leader: Roronoa Zoro · 38 cards from 12 unique |

- Lines with errors are skipped; the rest can still be imported. Import is off when no card was read.
- Import **replaces** the main deck and keeps the name, DON!! art and backs. The list's Leader is used if it has one; if not, the deck's Leader stays.
- With no Leader in either place, Import goes to Leader pick and adds the cards once one is picked.
- Cards the Leader can't use are left out and counted in the same toast as §10.3 **(proposed)**. More than 50 cards are all imported and the status badge reports it **(proposed)**.
- Nothing is saved until Save. Discard brings the old cards back.

## 12. Window sizes

Built for 1280 and wider. Below that the layouts stay usable, with no separate phone design. The steps are **proposed**.

| Width | Cards | Your Decks | Deck page | Builder |
|---|---|---|---|---|
| 1440+ | As drawn; the grid stays 5 across and cards grow | 4 across | As drawn | As drawn |
| 1280 to 1439 | As drawn, 5 across | 4 across | As drawn | Deck column stays 593; the search column narrows, still 4 across |
| 1024 to 1279 | Sidebar moves behind a "Filters" button in the search row and opens as a sheet; 4 across | 3 across | Header controls wrap under the title | Fills the window, no inset. Columns stack: search over deck, each with its own scroll and half the height |
| 640 to 1023 | 3 across; the search row wraps, quick filters scroll sideways | 2 across | Same | Same, 3 across |
| Under 640 | 2 across, side padding 16; dialogs fill the window | 1 across | Same; fans may wrap | Same, 2 across; Leader pick 2 across |

The header stops being pinned under 1024, so it never covers half a short window. The card dialog stacks its columns under 1024 and moves its arrows into its own top row. Widths are measured on the space left beside the friends rail.

## 13. Keyboard, touch and screen readers

**Keyboard**

| Where | Keys |
|---|---|
| Tile | Tab reaches the art, the art picker, then the deck button or stepper. Focus gives the same look as hover, without tilt, and opens the tooltip. Enter does what a click does. |
| Menus | Focus goes to the search box if there is one, otherwise to the first row. Up and Down move, Enter or Space picks, Esc closes and returns focus. |
| Segmented controls | Left and Right change the choice |
| Sort | On the handle, Up and Down move the rule |
| Card dialog | Left and Right go to the previous and next card |
| Dialogs | Focus stays inside and returns to the button that opened it |

**Touch (proposed).** There is no hover, so on devices without it:

- The controls are visible at rest, over a darkened strip at the card's top and bottom edge.
- A tap on the art does what a click does. Press and hold opens the tooltip, as on the board.
- Touch targets are at least 40px high: the 32 and 36px controls get a larger hit area without changing how they look.
- Sort rules are dragged by their handle; the rest of the row scrolls.

**Screen readers.** Tiles are named "{name}, {ID}". Steppers are groups named "{name}, 2 copies" with "Remove one copy" and "Add one copy". Number changes, "Created…", "Removed…" and result counts ("24 cards") are announced politely. Swatches and thumbnails are decorative. Disabled filters stay focusable (`aria-disabled`), so their reason can be read.

New text and fill pairs, such as white on the number badge, go into `scripts/contrast-pairs.json`. The yellow badge uses the pair that is already checked.

## 14. What this replaces

| Today | Becomes |
|---|---|
| "Card Database", "Showing 20 of N", Filter dialog, page numbers | §5 |
| `/sets` and "Browse sets" | Redirects to `/cards` |
| `/admin/cards` sharing `CardBrowser` | Its own copy with today's design |
| Tile that grows on hover, "+N" art badge | §6 |
| Deck rows, search, color filter and delete on `/decks` | §8, §9.4 |
| Builder pages `/decks/new` and `/decks/[id]` | §10, at `/decks/new` and `/decks/[id]/edit` |
| Backs, DON and DON Backs tabs | §10.6 |
| Rule check badges | The problem list, §4.3 |
| Clear button, "Saved {time}" | Removed; Save turning off shows that the deck is saved |
| Test Order tab, Export button | Deck page settings menu |

For these pages this document also replaces the 1.03 card hover scale in [Branding Guidelines](./BRANDING-GUIDELINES.md): tiles darken and tilt, and never grow. Everything else there still applies.

## 15. Flags for Cory

Choices made while writing this that nobody decided. Building goes ahead with them; say so if one is wrong.

1. **Problem list** wording and layout (§4.3).
2. **Messages:** cards removed by a new Leader, a card left out of a new deck, and the unsaved-changes prompt (§6.4, §10.3, §10.8).
3. **Footer Discard closes without asking,** also when a lot has changed (§10.1).
4. **Deck page settings:** menu order, the dialogs, and the copy's name (§9.4).
5. **"Find cards with the same effect"** clears the other filters and searches all sets (§7).
6. **List rows:** the art picker and deck button appear on hover at the right end of the second line (§5.7).
7. **Touch:** the tile's controls are always visible (§13).
8. **Below 1280:** how many cards across, and where the sidebar goes (§12).
9. **Card counts** next to sets and quick filter options, drawn on the canvas, are left out because no ticket provides them (§5.3).
10. **Darker surfaces:** the sidebar and builder use the page color, because the canvas's in-between shade has no token (§3.4).
11. **Error, loading and empty texts** marked as proposed in §5.8, §7, §8, §9.5 and §10.7.
12. **Navbar logo:** the wordmark "OPTCG" stands in for the Home tab. The app had no logo to link from, and the canvas draws none (§4.1).

## 16. Before the redesign

What main did at `b7febc5`, 2026-12-31, kept for reading the history:

- The old card browser was shared by `/cards` and `/admin/cards`. Since OPT-1162 it serves only admin, from `src/components/admin/card-browser/`.
- `src/lib/cards/latest-set.ts` already finds the latest booster set, used when the address has no filters.
- `validateDeck` in `src/lib/deck-builder/validation.ts` has every rule in §4.3, with `cardIds` for the cards at fault. `getDeckCardCopyLimit` handles cards without a copy limit.
- `SET_LEADER` in `src/lib/deck-builder/state.ts` keeps cards the new Leader can't use. It must remove them.
- `IMPORT_CARDS` in the same file **merges** the list into the deck. It must replace.
- `src/components/deck-builder/deck-navigation-guard.tsx` has the unsaved-changes prompt, the Back button handling and the snapshot. Keep the mechanics, change the prompt.
- `DeckCard` stores one art per card in a deck, so copies can't have different art.
- The board's tooltip, delay and press-and-hold are in `src/components/game/use-card-tooltip.tsx`; the tilt is in `src/components/game/card/card.tsx`; the flip is in `src/lib/motion.ts`.
