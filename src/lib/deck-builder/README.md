# Deck-builder state and validation

This directory owns the client deck state machine plus the pure parsing,
customization, and legality functions reused by UI and server-side playable-deck
checks.

| File                 | Purpose                                                                           |
| -------------------- | --------------------------------------------------------------------------------- |
| `state.ts`           | `DeckBuilderState`, action union, initial state, and reducer.                     |
| `validation.ts`      | Deck statistics, copy-limit overrides, leader restrictions, and legality results. |
| `parser.ts`          | Text deck-list parsing into `{ quantity, cardId }` lines.                         |
| `leader-fit.ts`      | Which cards a Leader can use, and how many copies a deck may hold.                |
| `builder-address.ts` | The builder dialog's addresses, and how to open it over a page.                   |
| `customization.ts`   | Available sleeve and DON!! art options.                                           |

## State machine

`DeckBuilderState` stores identity/name/format, leader, a `Map` of card entries,
sleeve and DON!! art, optional test order, dirty/saving flags, revision counters,
and the last successful save time.

The reducer action families are:

- metadata: `SET_NAME`;
- Leader: `PICK_LEADER`, which removes the cards the new Leader can't use, and
  `SET_LEADER_ART`;
- cards: `ADD_CARD`, `DECREMENT_CARD`, and `REPLACE_CARDS`, which replaces the
  main deck on import;
- customization: card art, sleeve, DON!! art, and DON!! back;
- persistence: `LOAD_DECK`, `RESTORE_SNAPSHOT`, `SAVE_START`, `SAVE_SUCCESS`, and
  `SAVE_ERROR`.

Composition changes clear a configured test order. Card quantities are clamped
through `getDeckCardCopyLimit`, so authored unlimited-copy rules are respected
instead of assuming four copies universally. `LOAD_DECK` restores serialized
cards to a `Map` and resets revisions.

Save completion is revision-gated: `SAVE_START` captures `editRevision`, and
`SAVE_SUCCESS` clears `isDirty` only when no edit occurred during the request.
It keeps the server's `updatedAt`, which the next save sends as `baseUpdatedAt`:
the API answers `409` when the deck changed meanwhile, and the builder asks
before it replaces that version. See the reducer cases in [`state.ts`](./state.ts) for exact transition behavior.

## The builder dialog

`DeckBuilderHost` in the root layout shows the dialog whenever the address is a
builder address. Open it over the current page with
`openDeckBuilder(newDeckAddress())` or `openDeckBuilder(editDeckAddress(id))`;
`newDeckAddress({ cardId, artId, deckName })` starts a deck with a card in it.
`DeckBuilderLink` is a link that does this. The addresses are `/decks/new` and
`/decks/[id]/edit`; loaded directly, those routes render Your Decks and the deck
page behind the dialog.

## Validation

`validateDeck(leader, cards)` returns `{ isValid, results, stats }`.
Current error checks cover leader presence, exactly 50 main-deck cards, copy
limits (including schema-authored unlimited overrides), leader color affinity,
schema-authored leader deck restrictions, banned/restricted cards, and Leader
cards in the main deck. `format` is accepted but currently unused; do not infer
format/block rotation behavior from the parameter.

`stats` reports total cards plus color, cost (10+ bucketed together), card type,
and trait breakdowns. `collectRuleModifications` supports both authored schema
encodings used by card data; target-filter evaluation is shared with the worker
through `shared/target-filter.ts`.

When changing legality, update `validation.ts` and the callers in
`src/lib/decks/` together so editor feedback and server-side playability remain
aligned.
